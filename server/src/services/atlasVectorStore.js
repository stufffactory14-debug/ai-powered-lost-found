const { EMBEDDING_DIMENSION } = require("../config/gemini");

const INDEX_NAME = "recovery_vector";
const FILTERS = ["category", "stateId", "cityId"];
const METADATA = ["type", ...FILTERS, "location", "revision"];
const idPattern = /^[a-f0-9]{24}$/;

function validEmbedding(values) {
  return Array.isArray(values) && values.length === EMBEDDING_DIMENSION && values.every(Number.isFinite);
}

function metadata(row) {
  return Object.fromEntries(METADATA.filter((key) => row[key] != null).map((key) => [key, row[key]]));
}

function squaredL2(query, vector) {
  let distance = 0;
  for (let i = 0; i < query.length; i++) distance += (query[i] - vector[i]) ** 2;
  return distance;
}

function checkIndex(index) {
  const fields = index?.latestDefinition?.fields || [];
  const vector = fields.find((field) => field.type === "vector" && field.path === "embedding");
  if (!index?.queryable || index.status !== "READY" || index.type !== "vectorSearch"
    || vector?.numDimensions !== EMBEDDING_DIMENSION || vector.similarity !== "euclidean"
    || (vector.quantization && vector.quantization !== "none")
    || !FILTERS.every((path) => fields.some((field) => field.type === "filter" && field.path === path))) {
    throw new Error("Atlas vector index unavailable or incompatible.");
  }
}

function atlasCollection(db, kind, signal) {
  if (!["text", "image"].includes(kind)) throw new Error("Invalid vector kind.");
  const name = kind + "_vectors";
  const records = db.collection(name);
  const options = { signal, maxTimeMS: Number(process.env.ATLAS_VECTOR_TIMEOUT_MS) || 6000 };

  async function ready() {
    signal?.throwIfAborted();
    const [index] = await records.listSearchIndexes(INDEX_NAME, options).toArray();
    checkIndex(index);
  }

  // One report per write. A newer revision cannot be replaced by a late worker.
  async function write({ ids, embeddings, metadatas }, mode) {
    signal?.throwIfAborted();
    const _id = ids[0];
    if (ids.length !== 1 || !idPattern.test(_id)) throw new Error("Invalid vector ID.");
    const fields = metadata(metadatas[0]);
    const revision = fields.revision ?? 0;
    if (!Number.isSafeInteger(revision) || revision < 0) throw new Error("Invalid revision.");
    const filter = { _id, $or: [{ revision: null }, { revision: { $lte: revision } }] };
    if (mode === "metadata") {
      const unset = Object.fromEntries(METADATA.filter((key) => !(key in fields)).map((key) => [key, ""]));
      const result = await records.updateOne(filter, { $set: fields, $unset: unset }, options);
      if (!result.matchedCount) throw new Error("Missing or newer vector.");
      return;
    }
    const embedding = embeddings[0];
    if (!validEmbedding(embedding)) throw new Error("Invalid embedding.");
    const row = { _id, embedding, ...fields };
    if (mode === "insert") return records.insertOne(row, options);
    return records.replaceOne(filter, row, { ...options, upsert: true });
  }

  return {
    name,
    ready,
    count: () => records.countDocuments({}, options),
    add: (record) => write(record, "insert"),
    upsert: (record) => write(record, "upsert"),
    update: (record) => write(record, "metadata"),
    async delete({ ids }) {
      signal?.throwIfAborted();
      if (ids.length !== 1 || !idPattern.test(ids[0])) throw new Error("Invalid deletion.");
      await records.deleteOne({ _id: ids[0] }, options);
    },
    async get({ ids, offset = 0, limit = 50, include = [] }) {
      signal?.throwIfAborted();
      if (!ids && (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)) throw new Error("Invalid page size.");
      const projection = { _id: 1 };
      if (include.includes("embeddings")) projection.embedding = 1;
      if (include.includes("metadatas")) for (const key of METADATA) projection[key] = 1;
      const rows = await records.find(ids ? { _id: { $in: ids } } : {}, { ...options, projection })
        .sort({ _id: 1 }).skip(offset).limit(ids ? ids.length : limit).toArray();
      return { ids: rows.map((row) => row._id), embeddings: rows.map((row) => row.embedding), metadatas: rows.map(metadata) };
    },
    async query({ queryEmbeddings, nResults, where }) {
      const query = queryEmbeddings[0];
      if (!validEmbedding(query) || !Number.isInteger(nResults) || nResults < 1 || nResults > 100) {
        throw new Error("Invalid vector query.");
      }
      await ready();
      // Both providers support the same server-built $eq/$and prefilter.
      // Recheck current MongoDB fields because the search index can lag edits.
      const rows = await records.aggregate([
        { $vectorSearch: {
          index: INDEX_NAME, path: "embedding", queryVector: query, exact: true, limit: nResults,
          ...(where && { filter: where }),
        } },
        ...(where ? [{ $match: where }] : []),
      ], options).toArray();
      // Score may refer to an older embedding. Only measure the current document.
      const hits = rows.filter((row) => idPattern.test(row._id) && validEmbedding(row.embedding))
        .map((row) => ({ id: row._id, metadata: metadata(row), distance: squaredL2(query, row.embedding) }))
        .sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id));
      return {
        ids: [hits.map((hit) => hit.id)],
        distances: [hits.map((hit) => hit.distance)],
        metadatas: [hits.map((hit) => hit.metadata)],
      };
    },
  };
}

module.exports = { atlasCollection, validEmbedding, metadata, squaredL2 };
