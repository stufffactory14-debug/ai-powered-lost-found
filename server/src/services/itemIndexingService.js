const { allowGemini, confirmed, eligibleText, canEmbed } = require("../config/aiPolicy");
const Item = require("../models/Item");
const { indexItemText } = require("./itemEmbeddingService");
const { indexItemImage } = require("./itemImageEmbeddingService");
const { getExistingTextCollection, getImageCollection } = require("../config/vectorStore");
const { vectorMetadata } = require("./itemLocationService");
const { vectorDeadline } = require("./providerDeadline");

const DEFAULT_MAX_RETRIES = 3;
const MAX_ALLOWED_RETRIES = 10;

function getMaxRetries() {
  const configured = Number.parseInt(process.env.ITEM_INDEX_MAX_RETRIES, 10);
  return Number.isInteger(configured) && configured > 0
    ? Math.min(configured, MAX_ALLOWED_RETRIES)
    : DEFAULT_MAX_RETRIES;
}

function isSuccessful(status) {
  return status === "SUCCEEDED";
}

function isEligible(status, attempts, repairMissing) {
  if (isSuccessful(status) && !repairMissing) return false;
  return (Number(attempts) || 0) < getMaxRetries();
}

function failureCode(error, operation) {
  if (error?.status === 429) return `${operation}_QUOTA`;
  const name = error && typeof error.name === "string" ? error.name : "Error";
  if (name === "ValidationError") return `${operation}_VALIDATION_FAILED`;
  if (name === "AbortError" || name === "TimeoutError") return `${operation}_TIMEOUT`;
  return `${operation}_UNAVAILABLE`;
}

// Store the work in the same MongoDB write as the edit, before contacting providers.
function planEditIndexes(item, changes, aiConfirmed) {
  const next = { ...item, ...changes };
  const approved = allowGemini() && confirmed(aiConfirmed) && next.category !== "Documents"
    && eligibleText(next.title, next.description);
  const revision = (item.editRevision || 0) + 1;
  const metadataChanged = ["category", "location", "stateId", "cityId"].some((key) => key in changes);
  const operations = {};
  if ("title" in changes || "description" in changes) operations.text = "EMBED";
  else if (metadataChanged) operations.text = "METADATA";
  if ("imageUrl" in changes) operations.image = changes.imageUrl ? "EMBED" : "DELETE";
  else if (metadataChanged && item.imageUrl) operations.image = "METADATA";

  const updates = {};
  const kinds = [];
  for (const [kind, operation] of Object.entries(operations)) {
    const prefix = `${kind}Index`;
    // A metadata edit cannot make an earlier failed replacement valid.
    // Leave its original embedding job for the bounded recovery command.
    if (operation === "METADATA" && item[`${prefix}Operation`] === "EMBED"
      && item[`${prefix}Status`] !== "SUCCEEDED") continue;
    updates[`${prefix}Revision`] = revision;
    updates[`${prefix}Operation`] = operation;
    updates[`${prefix}Attempts`] = 0;
    if (operation === "EMBED") updates[kind + "AIConfirmed"] = approved;
    if (operation === "DELETE") updates.imageAIConfirmed = false;
    const eligible = operation === "METADATA" ? item[prefix + "Status"] !== "SKIPPED" : approved;
    updates[prefix + "Status"] = operation === "DELETE" || eligible ? "PENDING" : "SKIPPED";
    updates[`${prefix}LastErrorCode`] = null;
    updates[`${prefix}edAt`] = null;
    updates[`${prefix}LastAttemptAt`] = null;
    kinds.push(kind);
  }
  return { updates, kinds };
}

async function syncVector(item, kind, operation, checkLease) {
  if (operation === "INSERT_MISSING") return indexItemText(item, checkLease, true);
  if (operation === "EMBED") {
    return kind === "text" ? indexItemText(item, checkLease) : indexItemImage(item, checkLease);
  }

  const collection = await (kind === "text" ? getExistingTextCollection : getImageCollection)(vectorDeadline());
  const ids = [String(item._id)];
  if (operation === "DELETE") {
    await checkLease();
    return collection.delete({ ids });
  }

  // Chroma silently ignores updates to missing IDs. Schedule missing vectors
  // for repair instead of reporting success or embedding during a location edit.
  const existing = await collection.get({ ids, include: ["metadatas"] });
  if (!existing.ids.includes(ids[0])) {
    throw Object.assign(new Error("Missing vector"), { code: "VECTOR_MISSING" });
  }
  await checkLease();
  await collection.update({ ids, metadatas: [vectorMetadata(item, kind)] });
}

function noActiveIndexLease() {
  return { $or: [{ indexLeaseUntil: null }, { indexLeaseUntil: { $lte: new Date() } }] };
}

async function runIndex(item, kind, { repairMissing = false } = {}) {
  const prefix = `${kind}Index`;
  const status = item[`${prefix}Status`];
  // Persist insert-only intent through an interrupted write or a lost provider
  // acknowledgement so retry:item-indexing can finish without overwriting.
  const repairOperation = kind === "text" ? "INSERT_MISSING" : "EMBED";
  const operation = repairMissing ? repairOperation : item[`${prefix}Operation`] || "EMBED";
  // Keep intentional skips out of leases, retry budgets and missing-only backfills.
  // An obsolete image still needs cleanup even when AI processing is disabled.
  const needsAI = operation === "EMBED" || operation === "INSERT_MISSING";
  if ((needsAI && (!allowGemini() || !canEmbed(item, kind))) || (operation !== "DELETE" && status === "SKIPPED")) {
    return { status, skipped: true };
  }
  const previous = item[`${prefix}Attempts`] || 0;
  const revision = item[`${prefix}Revision`] ?? null;
  if (kind === "image" && !item.imageUrl && operation !== "DELETE") {
    if (status !== "NOT_APPLICABLE") {
      await Item.updateOne({ _id: item._id, imageIndexRevision: revision }, { $set: { imageIndexStatus: "NOT_APPLICABLE" } });
      item.imageIndexStatus = "NOT_APPLICABLE";
    }
    return { status: "NOT_APPLICABLE", skipped: true };
  }
  if ((status === "NOT_APPLICABLE" && operation === "DELETE") || !isEligible(status, previous, repairMissing)) {
    return { status, skipped: true };
  }

  // A stale maintenance snapshot cannot overwrite a newer edit. The lease
  // expires if the process stops between the provider call and final write.
  const indexKey = { _id: item._id, [`${prefix}Revision`]: revision };
  const attempts = previous + 1;
  const indexLeaseUntil = new Date(Date.now() + 5 * 60_000);
  const start = {
    [`${prefix}Operation`]: operation,
    [`${prefix}Status`]: "PENDING",
    [`${prefix}Attempts`]: attempts,
    [`${prefix}LastAttemptAt`]: new Date(),
    [`${prefix}LastErrorCode`]: null,
  };
  const snapshot = {
    ...indexKey,
    editRevision: item.editRevision ?? null,
    ...(operation !== "DELETE" && { status: "ACTIVE" }),
  };
  const locked = await Item.updateOne({
    ...snapshot,
    ...(operation === "INSERT_MISSING" && { textIndexStatus: status ?? null }),
    [`${prefix}Attempts`]: previous || { $in: [0, null] },
    ...noActiveIndexLease(),
  }, { $set: { ...start, indexLeaseUntil } });
  if (!locked.matchedCount) return { status: "PENDING", skipped: true };
  Object.assign(item, start);

  const finish = {};
  let result;
  try {
    await syncVector(item, kind, operation, async () => {
      // Check again after slow provider calls. Never dispatch a write close
      // to lease expiry, even if the process paused during embedding.
      if (!await Item.exists({ ...snapshot, indexLeaseUntil })
        || indexLeaseUntil.getTime() - Date.now() <= 30000) {
        throw new Error("Index lease expired or report changed.");
      }
    });
    result = { status: operation === "DELETE" ? "NOT_APPLICABLE" : "SUCCEEDED", attempts };
    if (operation !== "DELETE") finish[`${prefix}edAt`] = new Date();
  } catch (error) {
    const code = failureCode(error, `${kind.toUpperCase()}_INDEX`);
    if (error?.code === "VECTOR_MISSING") finish[`${prefix}Operation`] = "EMBED";
    // A local cooldown did not issue an API call. Keep the retry budget.
    if (error?.code === "QUOTA_COOLDOWN") finish[`${prefix}Attempts`] = previous;
    finish[`${prefix}LastErrorCode`] = code;
    result = { status: "FAILED", attempts: finish[`${prefix}Attempts`] ?? attempts, errorCode: code };
    console.error("Item indexing failed:", code);
  }
  finish[`${prefix}Status`] = result.status;
  const saved = await Item.updateOne(
    { ...(operation === "INSERT_MISSING" ? snapshot : indexKey), indexLeaseUntil },
    { $set: finish, $unset: { indexLeaseUntil: 1 } },
  );
  if (!saved.matchedCount) return { status: "PENDING", skipped: true };
  Object.assign(item, finish);
  return result;
}

function runTextIndex(item, options) {
  return runIndex(item, "text", options);
}

function runImageIndex(item, options) {
  return runIndex(item, "image", options);
}

async function indexItem(item, options = {}) {
  const { kinds = ["text", "image"] } = options;
  const text = kinds.includes("text") ? await runTextIndex(item, options) : { status: item.textIndexStatus, skipped: true };
  const image = kinds.includes("image") ? await runImageIndex(item, options) : { status: item.imageIndexStatus, skipped: true };
  return { text, image };
}

async function retryItemIndexing(item) {
  // A recorded text repair must not start an unrelated legacy image job
  // (or vice versa) simply because the other status is absent.
  const kinds = ["text", "image"].filter((kind) => ["PENDING", "FAILED"].includes(item[`${kind}IndexStatus`]));
  return indexItem(item, { kinds });
}

const indexExistingItem = indexItem;

module.exports = {
  DEFAULT_MAX_RETRIES,
  MAX_ALLOWED_RETRIES,
  getMaxRetries,
  noActiveIndexLease,
  planEditIndexes,
  indexItem,
  indexExistingItem,
  retryItemIndexing,
  runTextIndex,
  runImageIndex,
};
