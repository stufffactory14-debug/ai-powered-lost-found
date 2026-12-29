const mongoose = require("mongoose");
const Claim = require("../models/Claim");
const Item = require("../models/Item");
const User = require("../models/User");

function workflowError(status, message) {
  return Object.assign(new Error(message), { workflowStatus: status });
}

function workflowFailure(res, error, message) {
  if (error.workflowStatus) return res.status(error.workflowStatus).json({ success: false, message: error.message });
  console.error(message, error.name);
  return res.status(500).json({ success: false, message });
}

const MAX_VERIFICATION_ANSWER_LENGTH = 500;
const MAX_CLARIFICATION_QUESTION_LENGTH = 500;
const MAX_CLARIFICATION_REPLY_LENGTH = 1000;

function safeClaimResponse(claim, { includeVerificationAnswer = false, includeClarification = false } = {}) {
  const response = {
    _id: claim._id,
    itemId: claim.itemId,
    claimedBy: claim.claimedBy,
    status: claim.status,
    kind: claim.kind || "OWNERSHIP_CLAIM",
    createdAt: claim.createdAt,
    reviewedAt: claim.reviewedAt,
  };

  if (includeVerificationAnswer) {
    if (claim.kind === "RECOVERY_REQUEST") response.finderMessage = claim.finderMessage;
    else response.verificationAnswer = claim.verificationAnswer;
  }

  if (includeClarification) {
    response.clarificationQuestion = claim.clarificationQuestion || null;
    response.clarificationRequestedAt = claim.clarificationRequestedAt || null;
    response.clarificationReply = claim.clarificationReply || null;
    response.clarificationRepliedAt = claim.clarificationRepliedAt || null;
  }

  return response;
}

async function createClaim(req, res) {
  const { itemId, verificationAnswer, finderMessage, kind = "OWNERSHIP_CLAIM" } = req.body || {};
  if (typeof itemId !== "string" || !mongoose.isValidObjectId(itemId)) {
    return res.status(400).json({ success: false, message: "A valid itemId is required." });
  }
  if (!["OWNERSHIP_CLAIM", "RECOVERY_REQUEST"].includes(kind)) {
    return res.status(400).json({ success: false, message: "Invalid request kind." });
  }
  const recovery = kind === "RECOVERY_REQUEST";
  if (recovery ? verificationAnswer !== undefined : finderMessage !== undefined) {
    return res.status(400).json({ success: false, message: "Provide only the message for this request type." });
  }
  const field = recovery ? "finderMessage" : "verificationAnswer";
  const message = recovery ? finderMessage : verificationAnswer;
  const validation = validateClarificationText(message, field, MAX_VERIFICATION_ANSWER_LENGTH);
  if (validation) return res.status(400).json({ success: false, message: validation });

  try {
    const claim = await mongoose.connection.transaction(async (session) => {
      // Every submission writes the same item before checking for duplicates.
      // MongoDB retries conflicting transactions with a fresh snapshot.
      const item = await Item.findOneAndUpdate(
        { _id: itemId, status: "ACTIVE", type: recovery ? "LOST" : "FOUND", userId: { $ne: req.userId } },
        { $inc: { requestRevision: 1 } },
        { session, timestamps: false },
      );
      if (!item) {
        if (!await Item.findById(itemId, null, { session })) throw workflowError(404, "Item not found.");
        throw workflowError(400, "Requests require an active report of the matching type from another user.");
      }
      if ((req.body.reportRevision ?? 0) !== (item.editRevision ?? 0)) {
        throw workflowError(409, "This report has changed. Reload the details before sending your request.");
      }
      if (await Claim.findOne({ itemId, claimedBy: req.userId, status: "PENDING" }, null, { session })) {
        throw workflowError(409, "You already have a pending request for this item.");
      }
      const [created] = await Claim.create([{ itemId, claimedBy: req.userId, kind, [field]: message.trim() }], { session });
      return created;
    });
    return res.status(201).json({ success: true, claim: safeClaimResponse(claim) });
  } catch (error) {
    return workflowFailure(res, error, "Unable to submit request.");
  }
}

async function getReceivedClaims(req, res) {
  try {
    const ownedItems = await Item.find({ userId: req.userId }).select("_id").lean();
    const itemIds = ownedItems.map((item) => item._id);
    if (itemIds.length === 0) {
      return res.status(200).json({ success: true, claims: [] });
    }

    const claims = await Claim.find({
      itemId: { $in: itemIds },
      claimedBy: { $ne: req.userId },
    }).sort({ createdAt: -1 }).lean();

    return res.status(200).json({
      success: true,
      claims: claims.map((claim) => safeClaimResponse(claim, { includeVerificationAnswer: true, includeClarification: true })),
    });
  } catch (error) {
    console.error("Received claims lookup failed:", error.name || "Error");
    return res.status(500).json({
      success: false,
      message: "Unable to fetch received claims.",
    });
  }
}

function safeItemSummary(item) {
  if (!item) return null;
  return {
    _id: item._id,
    title: item.title,
    description: item.description,
    category: item.category,
    type: item.type,
    status: item.status,
    imageUrl: item.imageUrl,
    location: item.location,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    handoverCompletedAt: item.handoverCompletedAt,
  };
}

async function getMyClaims(req, res) {
  try {
    const claims = await Claim.find({ claimedBy: req.userId }).sort({ createdAt: -1 }).lean();
    if (claims.length === 0) return res.status(200).json({ success: true, claims: [] });

    const itemIds = [...new Set(claims.map((claim) => claim.itemId?.toString()))];
    const items = await Item.find({ _id: { $in: itemIds } }).lean();
    const itemById = new Map(items.map((item) => [item._id.toString(), safeItemSummary(item)]));

    return res.status(200).json({
      success: true,
      claims: claims.map((claim) => ({
        ...safeClaimResponse(claim, { includeClarification: true }),
        ...(claim.kind === "RECOVERY_REQUEST" ? { finderMessage: claim.finderMessage } : {}),
        item: itemById.get(claim.itemId?.toString()) || null,
      })),
    });
  } catch (error) {
    console.error("My claims lookup failed:", error.name || "Error");
    return res.status(500).json({ success: false, message: "Unable to fetch your claims." });
  }
}

function validateClarificationText(value, fieldName, maximum) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > maximum) {
    return `${fieldName} must be a non-empty string of ${maximum} characters or fewer.`;
  }
  return null;
}

async function requestClarification(req, res) {
  const { claimId } = req.params;
  const { question } = req.body || {};
  const validationError = validateClarificationText(question, "question", MAX_CLARIFICATION_QUESTION_LENGTH);
  if (!mongoose.isValidObjectId(claimId)) return res.status(400).json({ success: false, message: "Invalid claim ID." });
  if (validationError) return res.status(400).json({ success: false, message: validationError });

  try {
    const claim = await Claim.findById(claimId);
    if (!claim) return res.status(404).json({ success: false, message: "Claim not found." });
    if (claim.status !== "PENDING") return res.status(409).json({ success: false, message: "Clarification is only available for pending claims." });

    const item = await Item.findById(claim.itemId);
    if (!item) return res.status(404).json({ success: false, message: "Item not found." });
    if (item.userId?.toString() !== req.userId?.toString()) return res.status(403).json({ success: false, message: "Only the item owner can request clarification." });
    if (claim.claimedBy?.toString() === req.userId?.toString()) return res.status(400).json({ success: false, message: "You cannot request clarification on your own claim." });
    if (item.status !== "ACTIVE") return res.status(409).json({ success: false, message: "Clarification is unavailable for inactive items." });
    if (claim.clarificationQuestion) return res.status(409).json({ success: false, message: "A clarification request has already been sent." });

    const updatedClaim = await Claim.findOneAndUpdate(
      { _id: claimId, status: "PENDING", clarificationQuestion: null },
      { $set: { clarificationQuestion: question.trim(), clarificationRequestedAt: new Date() } },
      { new: true },
    );
    if (!updatedClaim) return res.status(409).json({ success: false, message: "A clarification request has already been sent." });
    return res.status(200).json({ success: true, claim: safeClaimResponse(updatedClaim, { includeClarification: true }) });
  } catch (error) {
    console.error("Clarification request failed:", error.name || "Error");
    return res.status(500).json({ success: false, message: "Unable to request clarification." });
  }
}

async function replyToClarification(req, res) {
  const { claimId } = req.params;
  const { reply } = req.body || {};
  const validationError = validateClarificationText(reply, "reply", MAX_CLARIFICATION_REPLY_LENGTH);
  if (!mongoose.isValidObjectId(claimId)) return res.status(400).json({ success: false, message: "Invalid claim ID." });
  if (validationError) return res.status(400).json({ success: false, message: validationError });

  try {
    const claim = await Claim.findById(claimId);
    if (!claim) return res.status(404).json({ success: false, message: "Claim not found." });
    if (claim.status !== "PENDING") return res.status(409).json({ success: false, message: "Clarification is only available for pending claims." });
    if (claim.claimedBy?.toString() !== req.userId?.toString()) return res.status(403).json({ success: false, message: "Only the claimant can reply to clarification." });
    if (!claim.clarificationQuestion) return res.status(409).json({ success: false, message: "The item owner has not requested clarification." });
    if (claim.clarificationReply) return res.status(409).json({ success: false, message: "A clarification reply has already been submitted." });

    const item = await Item.findById(claim.itemId);
    if (!item) return res.status(404).json({ success: false, message: "Item not found." });
    if (item.status !== "ACTIVE") return res.status(409).json({ success: false, message: "Clarification is unavailable for inactive items." });

    const updatedClaim = await Claim.findOneAndUpdate(
      { _id: claimId, status: "PENDING", clarificationReply: null },
      { $set: { clarificationReply: reply.trim(), clarificationRepliedAt: new Date() } },
      { new: true },
    );
    if (!updatedClaim) return res.status(409).json({ success: false, message: "A clarification reply has already been submitted." });
    return res.status(200).json({ success: true, claim: safeClaimResponse(updatedClaim, { includeClarification: true }) });
  } catch (error) {
    console.error("Clarification reply failed:", error.name || "Error");
    return res.status(500).json({ success: false, message: "Unable to submit clarification reply." });
  }
}

async function reviewClaim(req, res) {
  const { claimId } = req.params;
  const { status } = req.body || {};
  if (!mongoose.isValidObjectId(claimId) || !["ACCEPTED", "REJECTED"].includes(status)) {
    return res.status(400).json({ success: false, message: "A valid claim ID and review status are required." });
  }
  try {
    const reviewed = await mongoose.connection.transaction(async (session) => {
      const claim = await Claim.findById(claimId, null, { session });
      if (!claim) throw workflowError(404, "Request not found.");
      const item = await Item.findById(claim.itemId, null, { session });
      if (!item) throw workflowError(404, "Item not found.");
      if (String(item.userId) !== String(req.userId)) throw workflowError(403, "Only the report creator can review this request.");
      if (String(claim.claimedBy) === String(req.userId)) throw workflowError(400, "You cannot review your own request.");
      if (claim.status !== "PENDING") throw workflowError(409, "Only pending requests can be reviewed.");

      if (status === "ACCEPTED") {
        if (claim.clarificationQuestion && !claim.clarificationReply) {
          throw workflowError(409, "Wait for the clarification reply before accepting.");
        }
        const handover = await Item.findOneAndUpdate(
          { _id: item._id, userId: req.userId, status: "ACTIVE", acceptedClaimId: null },
          { $set: { status: "HANDOVER_PENDING", acceptedClaimId: claim._id } },
          { session, new: true },
        );
        if (!handover) throw workflowError(409, "This item is no longer accepting requests.");
      }
      const reviewedAt = new Date();
      const updated = await Claim.findOneAndUpdate(
        { _id: claimId, status: "PENDING" }, { $set: { status, reviewedAt } }, { session, new: true },
      );
      if (!updated) throw workflowError(409, "This request has already been reviewed.");
      if (status === "ACCEPTED") {
        await Claim.updateMany(
          { itemId: item._id, status: "PENDING", _id: { $ne: claimId } },
          { $set: { status: "REJECTED", reviewedAt } }, { session },
        );
      }
      return updated;
    });
    return res.status(200).json({ success: true, claim: safeClaimResponse(reviewed) });
  } catch (error) {
    return workflowFailure(res, error, "Unable to review request.");
  }
}

async function loadHandover(req, session) {
  if (!mongoose.isValidObjectId(req.params.claimId)) throw workflowError(400, "Invalid claim ID.");
  const claim = await Claim.findById(req.params.claimId, null, { session });
  if (!claim) throw workflowError(404, "Request not found.");
  const item = await Item.findById(claim.itemId, null, { session }).select("+acceptedClaimId");
  if (!item) throw workflowError(404, "Item not found.");
  const isOwner = String(item.userId) === String(req.userId);
  if (!isOwner && String(claim.claimedBy) !== String(req.userId)) throw workflowError(403, "Only request participants can access handover.");
  if (claim.status !== "ACCEPTED" || String(item.acceptedClaimId) !== String(claim._id)) {
    throw workflowError(409, "No handover is available for this request.");
  }
  return { claim, item, isOwner };
}

async function getHandover(req, res) {
  try {
    const { claim, item, isOwner } = await loadHandover(req);
    const bothConsented = Boolean(claim.ownerContactConsentAt && claim.requesterContactConsentAt);
    const other = bothConsented
      ? await User.findById(isOwner ? claim.claimedBy : item.userId).select("email").lean()
      : null;
    return res.status(200).json({
      status: item.status,
      completedAt: item.handoverCompletedAt || null,
      consented: Boolean(isOwner ? claim.ownerContactConsentAt : claim.requesterContactConsentAt),
      bothConsented,
      email: other?.email || null,
      canConfirm: item.status === "HANDOVER_PENDING" && (item.type === "LOST" ? isOwner : !isOwner),
    });
  } catch (error) {
    return workflowFailure(res, error, "Unable to load handover.");
  }
}

async function consentToContact(req, res) {
  try {
    await mongoose.connection.transaction(async (session) => {
      const { claim, item, isOwner } = await loadHandover(req, session);
      const pending = await Item.updateOne(
        { _id: item._id, status: "HANDOVER_PENDING", acceptedClaimId: claim._id },
        { $inc: { requestRevision: 1 } }, { session, timestamps: false },
      );
      if (!pending.modifiedCount) throw workflowError(409, "Contact consent is closed.");
      const field = isOwner ? "ownerContactConsentAt" : "requesterContactConsentAt";
      await Claim.updateOne({ _id: claim._id, status: "ACCEPTED", [field]: null }, { $set: { [field]: new Date() } }, { session });
    });
    return res.status(200).json({ success: true });
  } catch (error) {
    return workflowFailure(res, error, "Unable to record consent.");
  }
}

async function confirmReceipt(req, res) {
  try {
    const { claim, item, isOwner } = await loadHandover(req);
    if (item.type === "LOST" ? !isOwner : isOwner) throw workflowError(403, "Only the recipient can confirm receipt.");
    const completedAt = new Date();
    const result = await Item.updateOne(
      { _id: item._id, status: "HANDOVER_PENDING", acceptedClaimId: claim._id },
      { $set: { status: "RESOLVED", handoverCompletedAt: completedAt } },
    );
    if (!result.modifiedCount) throw workflowError(409, "This handover is no longer pending.");
    return res.status(200).json({ success: true, completedAt });
  } catch (error) {
    return workflowFailure(res, error, "Unable to confirm receipt.");
  }
}

module.exports = {
  createClaim,
  getReceivedClaims,
  getMyClaims,
  requestClarification,
  replyToClarification,
  reviewClaim,
  getHandover,
  consentToContact,
  confirmReceipt,
};
