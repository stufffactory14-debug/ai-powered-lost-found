const mongoose = require("mongoose");
const { isDeepStrictEqual } = require("node:util");
const { atlasCollection, validEmbedding } = require("../src/services/atlasVectorStore");
const { getExistingTextCollection, getExistingImageCollection } = require("../src/config/chroma");
const { vectorMetadata, chromaLocationFilter } = require("../src/services/itemLocationService");
const { chromaDeadline } = require("../src/services/providerDeadline");

function options(args) {
  const result = { execute: false, batchSize: 20 };
  if (args.length === 1 && args[0] === "--check") return { check: true };
  const seen = new Set();
  for (const arg of args) {
    const [key, value] = arg.split("=");
    if (seen.has(key)) throw new Error("Duplicate option.");
    seen.add(key);
    if (arg === "--execute") result.execute = true;
    else if (/^--confirm-db=[\w-]+$/.test(arg)) result.database = value;
    else if (/^--batch-size=[1-9]\d*$/.test(arg) && Number(value) <= 50) result.batchSize = Number(value);
    else throw new Error("Invalid option.");
  }
  if (result.execute !== Boolean(result.database)) throw new Error("Execution requires explicit database confirmation.");
  return result;
}

function byId(page, ids) {
  const rows = new Map();
  for (const [i, id] of page.ids.entries()) {
    if (!ids.includes(id) || rows.has(id)) throw new Error("Unexpected vector ID.");
    rows.set(id, { embedding: page.embeddings[i], meta: page.metadatas[i] });
  }
  return rows;
}

// Walk MongoDB by stable report ID. Never copy a free-standing vector, private
// document text or arbitrary provider metadata into the destination.
async function copyKind({ kind, reports, source, target, batchSize, execute }) {
  const counts = { source: await (await source()).count(), destination: await target().count(),
    missing: 0, inactiveMissing: 0, invalid: 0, stale: 0, conflicts: 0, unchanged: 0, eligible: 0, inserted: 0 };
  let after;
  let seenSource = 0;
  let seenTarget = 0;
  const revision = kind + "IndexRevision";
  const status = kind + "IndexStatus";
  const projection = { _id: 1, status: 1, type: 1, category: 1, location: 1, stateId: 1, cityId: 1,
    imageUrl: 1, [revision]: 1, [status]: 1, indexLeaseUntil: 1 };
  while (true) {
    const batch = await reports.find(after ? { _id: { $gt: after } } : {}, { projection })
      .sort({ _id: 1 }).limit(batchSize).toArray();
    if (!batch.length) break;
    after = batch.at(-1)._id;
    const ids = batch.map((item) => String(item._id));
    const request = { ids, include: ["embeddings", "metadatas"] };
    const from = byId(await (await source()).get(request), ids);
    const to = byId(await target().get(request), ids);
    seenSource += from.size;
    seenTarget += to.size;
    for (const item of batch) {
      const id = String(item._id);
      const row = from.get(id);
      const existing = to.get(id);
      if (kind === "image" && !item.imageUrl?.trim()) {
        if (row || existing) counts.stale++;
        continue;
      }
      if (!row) {
        if (item.status === "ACTIVE") counts.missing++;
        else counts.inactiveMissing++;
        if (existing) counts.conflicts++;
        continue;
      }
      if (!/^[a-f0-9]{24}$/.test(id) || !validEmbedding(row.embedding) || !row.meta
        || !["FOUND", "LOST"].includes(item.type) || !item.category
        || (item[revision] != null && (!Number.isSafeInteger(item[revision]) || item[revision] < 1))) {
        counts.invalid++;
        continue;
      }
      const meta = vectorMetadata(item, kind);
      if (item.indexLeaseUntil > new Date() || (item[status] != null && item[status] !== "SUCCEEDED")
        || (row.meta.revision ?? null) !== (item[revision] ?? null)
        || ["type", "category", "location", "stateId", "cityId"].some((key) =>
          row.meta[key] != null && row.meta[key] !== meta[key])) {
        counts.stale++;
        continue;
      }
      if (existing) {
        if (isDeepStrictEqual(existing, { embedding: row.embedding, meta })) counts.unchanged++;
        else counts.conflicts++;
        continue;
      }
      counts.eligible++;
      if (!execute) continue;
      // Inserts only. A competing write is a conflict, even after a clean preview.
      try {
        await target().add({ ids: [id], embeddings: [row.embedding], metadatas: [meta] });
        counts.inserted++;
      } catch (error) {
        if (error.code !== 11000) throw error;
        counts.conflicts++;
      }
    }
    if (batch.length < batchSize) break;
  }
  counts.sourceWithoutReport = counts.source - seenSource;
  counts.destinationWithoutReport = counts.destination - seenTarget;
  return counts;
}

// Primary reads establish storage coverage. Separate self-queries check that
// each stored ID is actually retrievable with its current filter metadata.
async function visibility(target) {
  const total = await target().count();
  let visible = 0;
  for (let offset = 0; offset < total;) {
    const page = await target().get({ offset, limit: 20, include: ["embeddings", "metadatas"] });
    if (!page.ids.length) throw new Error("Collection changed while checking.");
    for (const [i, id] of page.ids.entries()) {
      const result = await target().query({
        queryEmbeddings: [page.embeddings[i]], nResults: 100, ...chromaLocationFilter(page.metadatas[i]),
      });
      const position = result.ids[0].indexOf(id);
      if (position >= 0 && result.distances[0][position] === 0) visible++;
    }
    offset += page.ids.length;
  }
  return { total, visible };
}

async function main(args) {
  const opts = options(args);
  require("dotenv").config({ quiet: true });
  await mongoose.connect(process.env.MONGODB_URI, { autoCreate: false, autoIndex: false, serverSelectionTimeoutMS: 8000 });
  const db = mongoose.connection.db;
  if (opts.execute && db.databaseName !== opts.database) throw new Error("Wrong target.");
  const target = (kind) => atlasCollection(db, kind, AbortSignal.timeout(Number(process.env.ATLAS_VECTOR_TIMEOUT_MS) || 6000));
  const stores = { text: getExistingTextCollection, image: getExistingImageCollection };
  if (opts.check || opts.execute) {
    for (const kind of Object.keys(stores)) await target(kind).ready();
    console.log("Both Atlas vector indexes are queryable and compatible.");
    if (opts.check) {
      for (const kind of Object.keys(stores)) {
        const result = await visibility(() => target(kind));
        console.log(kind, JSON.stringify(result));
        if (result.visible !== result.total) process.exitCode = 2;
      }
      return;
    }
  }
  console.log(opts.execute ? "Insert-only copy" : "Read-only preview");
  for (const [kind, getCollection] of Object.entries(stores)) {
    const counts = await copyKind({ ...opts, kind, reports: db.collection("items"),
      source: () => getCollection(chromaDeadline()), target: () => target(kind) });
    console.log(kind, JSON.stringify(counts));
    if (counts.invalid || counts.stale || counts.conflicts || counts.missing ||
      counts.sourceWithoutReport || counts.destinationWithoutReport) process.exitCode = 2;
  }
}

if (require.main === module) {
  main(process.argv.slice(2)).finally(() => mongoose.disconnect()).catch(() => {
    console.error("Vector check or copy stopped. Verify flags, database, provider availability and index readiness. Preview again before resuming.");
    process.exitCode = 1;
  });
}

module.exports = { copyKind, options, visibility };
