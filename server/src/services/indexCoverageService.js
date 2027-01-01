const Item = require("../models/Item");
const { EMBEDDING_DIMENSION } = require("../config/gemini");
const { getExistingTextCollection, getExistingImageCollection } = require("../config/vectorStore");
const { vectorDeadline } = require("./providerDeadline");
const { runTextIndex, getMaxRetries } = require("./itemIndexingService");

const PAGE_SIZE = 50;
const DEFAULT_BATCH_SIZE = 5;
const MAX_BATCH_SIZE = 50;

async function inspectCollection(kind, expected, getCollection) {
  const counts = {
    expected, valid: 0, missing: expected, staleRevisions: 0, invalidDimensions: 0,
    nonFinite: 0, blockedByStatus: 0, orphaned: 0, inactive: 0, withoutPhoto: 0,
  };
  const total = await (await getCollection(vectorDeadline())).count();
  if (!Number.isSafeInteger(total) || total < 0) throw new Error("Invalid vector count.");

  // Scan vectors in pages so stray IDs are visible too. No documents or user
  // fields are requested. Inactive reports still own their historical vectors.
  for (let offset = 0; offset < total;) {
    const collection = await getCollection(vectorDeadline());
    const { ids, embeddings, metadatas } = await collection.get({
      limit: PAGE_SIZE, offset, include: ["embeddings", "metadatas"],
    });
    if (!ids.length || embeddings.length !== ids.length || metadatas.length !== ids.length) {
      throw new Error("Incomplete vector page.");
    }
    const mongoIds = ids.filter((id) => /^[a-f0-9]{24}$/.test(id));
    const reports = await Item.find({ _id: { $in: mongoIds } },
      `_id status imageUrl ${kind}IndexRevision ${kind}IndexStatus`).lean();
    const byId = new Map(reports.map((report) => [String(report._id), report]));

    for (const [i, id] of ids.entries()) {
      const item = byId.get(id);
      if (!item) { counts.orphaned++; continue; }
      if (item.status !== "ACTIVE") { counts.inactive++; continue; }
      if (kind === "image" && !item.imageUrl?.trim()) { counts.withoutPhoto++; continue; }
      counts.missing--;
      const status = item[`${kind}IndexStatus`];
      const stale = (item[`${kind}IndexRevision`] ?? null) !== (metadatas[i]?.revision ?? null);
      const wrongSize = embeddings[i]?.length !== EMBEDDING_DIMENSION;
      const nonFinite = !wrongSize && !embeddings[i].every(Number.isFinite);
      const blocked = status != null && status !== "SUCCEEDED";
      if (stale) counts.staleRevisions++;
      if (wrongSize) counts.invalidDimensions++;
      if (nonFinite) counts.nonFinite++;
      if (blocked) counts.blockedByStatus++;
      if (!stale && !wrongSize && !nonFinite && !blocked) counts.valid++;
    }
    offset += ids.length;
  }
  if (counts.missing < 0) throw new Error("Collection changed while scanning.");
  counts.coveragePercent = expected ? Number((100 * counts.valid / expected).toFixed(2)) : null;
  return counts;
}

async function diagnoseCoverage() {
  const active = await Item.countDocuments({ status: "ACTIVE" });
  const images = await Item.countDocuments({ status: "ACTIVE", imageUrl: /\S/ });
  const text = await inspectCollection("text", active, getExistingTextCollection);
  const image = await inspectCollection("image", images, getExistingImageCollection);
  return { active, text, image };
}

async function reconcileText({ execute = false, batchSize = DEFAULT_BATCH_SIZE, includeSucceeded = false } = {}) {
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > MAX_BATCH_SIZE) {
    throw new Error("Invalid batch size.");
  }
  const counts = {
    mode: execute ? "execute" : "dry-run", batchSize, scanned: 0, present: 0, missing: 0,
    busyOrExhausted: 0, selected: 0, succeeded: 0, conflicts: 0, failed: 0,
  };
  // Leave PENDING and FAILED work to retry:item-indexing. Lean reads preserve
  // the difference between absent legacy fields and Mongoose defaults.
  const filter = { status: "ACTIVE", textIndexStatus: includeSucceeded ? { $in: [null, "SUCCEEDED"] } : null };
  const fields = "_id editRevision textIndexRevision textIndexStatus textIndexAttempts +indexLeaseUntil";
  let after;
  while (true) {
    const reports = await Item.find({ ...filter, ...(after && { _id: { $gt: after } }) },
      execute ? fields + " +textAIConfirmed title description type category location stateId cityId" : fields)
      .sort({ _id: 1 }).limit(PAGE_SIZE).lean();
    if (!reports.length) break;
    after = reports.at(-1)._id;
    const ids = reports.map((item) => String(item._id));
    const collection = await getExistingTextCollection(vectorDeadline());
    const found = await collection.get({ ids, include: [] });
    if (!Array.isArray(found.ids) || found.ids.some((id) => !ids.includes(id))) {
      throw new Error("Invalid vector lookup.");
    }
    const present = new Set(found.ids);
    for (const report of reports) {
      counts.scanned++;
      if (present.has(String(report._id))) { counts.present++; continue; }
      counts.missing++;
      if (report.indexLeaseUntil > new Date() || report.textIndexAttempts >= getMaxRetries()) {
        counts.busyOrExhausted++;
        continue;
      }
      if (counts.selected >= batchSize) continue;
      counts.selected++;
      if (!execute) continue;
      const result = await runTextIndex(report, { repairMissing: true });
      if (result.skipped) counts.conflicts++;
      else if (result.status === "SUCCEEDED") counts.succeeded++;
      else {
        counts.failed++;
        // Stop on the first provider failure. The existing retry command
        // owns that attempt now. Don't burn the rest of the batch's quota.
        counts.stopped = result.errorCode;
        return counts;
      }
    }
    if (reports.length < PAGE_SIZE || (execute && counts.selected >= batchSize)) break;
  }
  return counts;
}

module.exports = { diagnoseCoverage, reconcileText, DEFAULT_BATCH_SIZE, MAX_BATCH_SIZE };
