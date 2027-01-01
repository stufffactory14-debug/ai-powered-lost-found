const mongoose = require("mongoose");
const Claim = require("../models/Claim");
const Item = require("../models/Item");
const { isCloudinaryConfigured } = require("../config/cloudinary");
const { ALLOWED_CATEGORIES } = require("../services/itemCategorizationService");
const { parseReportLocation } = require("../services/itemLocationService");
const { uploadImage } = require("../services/reportImageService");
const { saveWithCleanup, discardFailedUpload } = require("../services/reportCleanupService");
const { indexItem, noActiveIndexLease, planEditIndexes } = require("../services/itemIndexingService");

const allowed = new Set([
  "aiConfirmed", "revision", "title", "description", "category", "stateId", "city", "area", "verificationQuestion", "removeImage",
]);
const conflict = "The report changed or is being indexed. Refresh My Items before editing again.";

function parseEdit(item, body, file) {
  if (Object.keys(body).some((key) => !allowed.has(key))) return { error: "Unsupported report field." };
  if (!["number", "string"].includes(typeof body.revision)
    || !/^(0|[1-9]\d*)$/.test(body.revision) || !Number.isSafeInteger(Number(body.revision))) {
    return { error: "A valid report revision is required." };
  }
  if (Number(body.revision) !== (item.editRevision ?? 0)) return { error: conflict, status: 409 };

  const changes = {};
  for (const [key, max] of [["title", 200], ["description", 5000], ["category", 80], ["verificationQuestion", 500]]) {
    if (!Object.hasOwn(body, key)) continue;
    if (typeof body[key] !== "string" || body[key].length > max || (!body[key].trim() && key !== "verificationQuestion")) {
      return { error: `Invalid ${key}. Use up to ${max} characters.` };
    }
    if (key === "verificationQuestion" && item.type !== "FOUND") return { error: "Only found reports have a verification question." };
    const value = body[key].trim();
    if (key === "category" && !ALLOWED_CATEGORIES.includes(value)) return { error: "Select a valid category." };
    if (value !== (item[key] ?? "")) changes[key] = value;
  }

  if (["stateId", "city", "area"].some((key) => Object.hasOwn(body, key))) {
    const location = parseReportLocation(body);
    if (location.error) return { error: location.error };
    for (const [key, value] of Object.entries(location.fields)) {
      if (value !== item[key]) changes[key] = value;
    }
  }

  if (body.removeImage !== undefined) {
    if (![true, "true"].includes(body.removeImage) || file) return { error: "Choose either replacement or removal." };
    if (item.imageUrl) changes.imageUrl = null;
  }
  if (file && !file.buffer?.length) return { error: "Choose a non-empty JPEG or PNG image." };
  if (!file && !Object.keys(changes).length) return { error: "No changes to save." };
  return { changes };
}

async function editReport(req, res) {
  const { id } = req.params;
  const fail = (status, message) => res.status(status).json({ success: false, message });
  if (!mongoose.isValidObjectId(id)) return fail(400, "Invalid item ID.");
  const owner = { _id: id, userId: req.userId };
  let upload;
  let saved;
  try {
    const item = await Item.findOne(owner, "+imagePublicId +acceptedClaimId +requestRevision +indexLeaseUntil").lean();
    if (!item) return fail(404, "Report not found or not owned by you.");
    if (item.status !== "ACTIVE" || item.acceptedClaimId) return fail(409, "Only active reports can be edited.");
    if (item.indexLeaseUntil > new Date()) return fail(409, conflict);
    const edit = parseEdit(item, req.body || {}, req.file);
    if (edit.error) return fail(edit.status || 400, edit.error);
    if (await Claim.exists({ itemId: id, status: { $in: ["PENDING", "ACCEPTED"] } })) {
      return fail(409, "Editing is locked while a request is pending or accepted.");
    }

    if (req.file) {
      if (!isCloudinaryConfigured()) return fail(503, "Photo uploads are unavailable.");
      try {
        upload = await uploadImage(req.file.buffer);
      } catch {
        return fail(502, "Photo upload failed. Your original report is unchanged.");
      }
      Object.assign(edit.changes, upload);
    }

    const { updates, kinds } = planEditIndexes(item, edit.changes, req.body.aiConfirmed);
    const update = { $set: { ...edit.changes, ...updates }, $inc: { editRevision: 1 } };
    if (edit.changes.imageUrl === null) {
      delete update.$set.imageUrl;
      update.$unset = { imageUrl: 1, imagePublicId: 1 };
    }

    // Submission increments requestRevision transactionally. This compare-and-set
    // also catches concurrent edits, acceptance, resolution and indexing work.
    const save = (session) => Item.findOneAndUpdate({
      ...owner, status: "ACTIVE", acceptedClaimId: null,
      requestRevision: item.requestRevision ?? null,
      editRevision: item.editRevision ?? null,
      updatedAt: item.updatedAt ?? null,
      ...noActiveIndexLease(),
    }, update, { returnDocument: "after", runValidators: true, session });
    saved = "imageUrl" in edit.changes && item.imageUrl
      ? await saveWithCleanup(item, false, save)
      : await save();
    if (!saved) {
      if (upload) await discardFailedUpload(upload);
      return fail(409, conflict);
    }

    let recovery = false;
    try {
      // The confirmation fields are private, so restore the values from this atomic edit.
      if ("textAIConfirmed" in updates) saved.textAIConfirmed = updates.textAIConfirmed;
      if ("imageAIConfirmed" in updates) saved.imageAIConfirmed = updates.imageAIConfirmed;
      const result = await indexItem(saved, { kinds });
      recovery = kinds.some((kind) => ["FAILED", "PENDING"].includes(result[kind].status));
    } catch {
      recovery = true;
    }
    return res.status(200).json({
      success: true,
      message: recovery ? "Report saved. Search indexing needs recovery. No need to resubmit." : "Report updated successfully.",
    });
  } catch (error) {
    if (upload && !saved) await discardFailedUpload(upload);
    console.error("Report update failed:", error.name);
    return fail(500, "Unable to confirm the update. Refresh My Items before retrying.");
  }
}

module.exports = { editReport };
