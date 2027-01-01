const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const mongoose = require("mongoose");
const { atlasCollection, squaredL2 } = require("../src/services/atlasVectorStore");
const { vectorProvider, getExistingImageCollection } = require("../src/config/vectorStore");
const { validateEnvironment } = require("../src/config/security");
const { copyKind, options, visibility } = require("./migrate-vectors");

const id = (n) => n.toString(16).padStart(24, "0");
const vector = (...values) => values.concat(Array(3072 - values.length).fill(0));
const meta = { type: "FOUND", category: "Bags", stateId: "in-19", cityId: "bengaluru" };
const record = (n, embedding, revision = 1) => ({
  ids: [id(n)], embeddings: [embedding], metadatas: [{ ...meta, revision }],
});
const index = {
  status: "READY", queryable: true, type: "vectorSearch",
  latestDefinition: { fields: [
    { type: "vector", path: "embedding", numDimensions: 3072, similarity: "euclidean" },
    ...["stateId", "cityId", "category"].map((path) => ({ type: "filter", path })),
  ] },
};

function cursor(rows) {
  return {
    sort() { return this; },
    skip(n) { return cursor(rows.slice(n)); },
    limit(n) { return cursor(rows.slice(0, n)); },
    async toArray() { return rows; },
  };
}

function fixture() {
  const rows = new Map();
  const records = {
    countDocuments: async () => rows.size,
    listSearchIndexes: () => cursor([index]),
    find: (filter) => cursor([...rows.values()].filter((r) => !filter._id || filter._id.$in.includes(r._id))),
    async insertOne(row) {
      if (rows.has(row._id)) throw Object.assign(new Error("Duplicate"), { code: 11000 });
      rows.set(row._id, row);
    },
    async replaceOne(filter, row) {
      assert.ok(filter.$or);
      rows.set(row._id, row);
    },
    async updateOne({ _id }, { $set, $unset }) {
      if (!rows.has(_id)) return { matchedCount: 0 };
      const row = Object.assign(rows.get(_id), $set);
      for (const key of Object.keys($unset)) delete row[key];
      return { matchedCount: 1 };
    },
    deleteOne: async ({ _id }) => rows.delete(_id),
    aggregate(pipeline) {
      this.last = pipeline;
      return cursor([...rows.values()]);
    },
  };
  const db = { collection: () => records };
  return { db, rows, records, store: atlasCollection(db, "text") };
}

test("Atlas is the default in development and production, with an explicit Chroma override", () => {
  assert.equal(vectorProvider({}), "atlas");
  assert.equal(vectorProvider({ VECTOR_STORE_PROVIDER: "chroma" }), "chroma");
  assert.equal(vectorProvider({ NODE_ENV: "production" }), "atlas");
  const env = {
    NODE_ENV: "production", JWT_SECRET: randomUUID(), JWT_EXPIRES_IN: "1h",
    CORS_ORIGINS: "https://fixture.invalid", MONGODB_URI: "mongodb://fixture.invalid/db",
    CLOUDINARY_CLOUD_NAME: "fixture", CLOUDINARY_API_KEY: "fixture", CLOUDINARY_API_SECRET: "fixture",
  };
  validateEnvironment(env);
  for (const [key, value] of [["VECTOR_STORE_PROVIDER", "unknown"], ["ATLAS_VECTOR_TIMEOUT_MS", "0"]]) {
    assert.throws(() => validateEnvironment({ ...env, [key]: value }), { configKey: key });
  }
  assert.throws(() => validateEnvironment({ ...env, VECTOR_STORE_PROVIDER: "chroma" }), { configKey: "CHROMA_URL" });
});

test("Atlas uses exact retrieval, prefilters and rechecks current fields, recalculates distance and breaks ties", async () => {
  const { store, records } = fixture();
  const query = vector(1);
  const boundary = vector(0.5, 0.5, 0.5);
  assert.equal(squaredL2(query, boundary), 0.75);
  assert.equal(squaredL2(query, vector(-1)), 4);
  await store.upsert(record(3, vector(-1)));
  await store.upsert(record(2, boundary));
  await store.upsert(record(1, boundary));
  const where = { $and: [{ stateId: { $eq: meta.stateId } }, { category: { $eq: meta.category } }] };
  const result = await store.query({ queryEmbeddings: [query], nResults: 10, where });
  assert.deepEqual(records.last[0].$vectorSearch, {
    index: "recovery_vector", path: "embedding", queryVector: query, exact: true, limit: 10, filter: where,
  });
  assert.deepEqual(records.last[1], { $match: where });
  assert.deepEqual(result.ids[0], [id(1), id(2), id(3)]);
  assert.deepEqual(result.distances[0], [0.75, 0.75, 4]);
  assert.ok(!JSON.stringify(result).includes("embedding"));
});

test("missing, building or incompatible index fails closed, aborts propagate", async () => {
  const { db, records, store } = fixture();
  for (const indexes of [[], [{ ...index, queryable: false }], [{ ...index, status: "BUILDING" }],
    [{ ...index, latestDefinition: { fields: [] } }]]) {
    records.listSearchIndexes = () => cursor(indexes);
    await assert.rejects(store.query({ queryEmbeddings: [vector(1)], nResults: 1 }));
    assert.equal(records.last, undefined);
  }
  await assert.rejects(atlasCollection(db, "text", AbortSignal.abort()).ready(), { name: "AbortError" });
});

test("insert-only repair, replacement, metadata-only location change, bounded scans and repeat cleanup", async () => {
  const { store, rows } = fixture();
  await store.add(record(1, vector(1)));
  await assert.rejects(store.add(record(1, vector(2))), { code: 11000 });
  assert.equal(rows.get(id(1)).embedding[0], 1);
  await store.upsert(record(1, vector(2), 2));
  await store.update({ ids: [id(1)], metadatas: [{ type: "FOUND", category: "Other", revision: 3 }] });
  const row = rows.get(id(1));
  assert.equal(row.embedding[0], 2);
  assert.equal(row.cityId, undefined);
  assert.equal(row.revision, 3);
  await store.upsert(record(2, vector(3)));
  assert.deepEqual((await store.get({ offset: 1, limit: 1 })).ids, [id(2)]);
  await store.delete({ ids: [id(1)] });
  await store.delete({ ids: [id(1)] });
  assert.equal(await store.count(), 1);
  await assert.rejects(store.add(record(3, [1])));
  await assert.rejects(store.add(record(3, vector(NaN))));
});

test("a persisted record can be absent until the search index catches up", async () => {
  const { store, records } = fixture();
  await store.add(record(1, vector(1)));
  const aggregate = records.aggregate;
  records.aggregate = () => cursor([]);
  assert.deepEqual(await visibility(() => store), { total: 1, visible: 0 });
  records.aggregate = aggregate;
  assert.deepEqual(await visibility(() => store), { total: 1, visible: 1 });
});

test("migration defaults to preview and requires both execution guards", () => {
  assert.equal(options([]).execute, false);
  for (const args of [["--execute"], ["--confirm-db=test"], ["--batch-size=51"], ["--exec"]]) {
    assert.throws(() => options(args));
  }
  assert.equal(options(["--execute", "--confirm-db=test"]).database, "test");
});

test("batched copy preserves legacy metadata, skips invalid/stale records and never overwrites conflicts", async () => {
  const source = fixture();
  const target = fixture();
  const items = Array.from({ length: 7 }, (_, i) => ({
    ...meta, _id: id(i + 1), status: "ACTIVE", location: "Library", textIndexRevision: 1,
  }));
  delete items[0].textIndexRevision;
  delete items[0].stateId;
  delete items[0].cityId;
  for (const item of items.slice(0, 6)) {
    source.rows.set(item._id, { ...item, revision: item.textIndexRevision, embedding: vector(1), private: "ignored" });
  }
  source.rows.get(id(3)).revision = 2;
  source.rows.get(id(4)).embedding = [1];
  source.rows.get(id(5)).cityId = "different";
  await target.store.add(record(6, vector(2)));
  const run = (execute) => copyKind({
    kind: "text", batchSize: 2, execute,
    reports: { find: (f) => cursor(items.filter((r) => !f._id || r._id > f._id.$gt)) },
    source: () => source.store, target: () => target.store,
  });
  const preview = await run(false);
  assert.equal(preview.eligible, 2);
  assert.equal(preview.stale, 2);
  assert.equal(preview.invalid, 1);
  assert.equal(preview.conflicts, 1);
  assert.equal(preview.missing, 1);
  assert.equal(target.rows.size, 1);
  assert.equal((await run(true)).inserted, 2);
  const repeat = await run(true);
  assert.equal(repeat.inserted, 0);
  assert.equal(repeat.unchanged, 2);
  assert.equal(target.rows.get(id(1)).cityId, undefined);
  assert.equal(target.rows.get(id(2)).cityId, meta.cityId);
  assert.equal(target.rows.get(id(6)).embedding[0], 2);
  assert.equal(target.rows.get(id(1)).private, undefined);
});

test("Atlas controller integration rejects stale/ineligible hits, preserves privacy and falls back on outages", async (t) => {
  const { db, store, records, rows } = fixture();
  const previous = mongoose.connection.db;
  const originalEnv = process.env;
  process.env = { ...process.env, VECTOR_STORE_PROVIDER: "atlas", IMAGE_SEARCH_MAX_DISTANCE: "0.75", SEMANTIC_SEARCH_MAX_DISTANCE: "0.75" };
  mongoose.connection.db = db;
  t.after(() => { mongoose.connection.db = previous; process.env = originalEnv; });
  assert.equal(getExistingImageCollection().name, "image_vectors");
  const gemini = require("../src/config/gemini");
  t.mock.method(gemini, "generateEmbedding", async () => vector(1));
  t.mock.method(gemini, "generateImageEmbedding", async () => vector(1));
  const Item = require("../src/models/Item");
  const { searchItems, searchItemsByImage } = require("../src/controllers/itemController");
  const items = [];
  for (let n = 1; n <= 8; n++) {
    await store.upsert(record(n, n === 7 ? vector(0.5, 0.5, 0.5) : vector(1)));
    items.push({ _id: id(n), userId: n === 2 ? id(20) : id(21), title: "Bag",
      status: n === 3 ? "RESOLVED" : n === 4 ? "HANDOVER_PENDING" : "ACTIVE",
      revision: n === 5 ? 2 : 1 });
  }
  // Simulate delayed index updates: deleted report, wrong vector revision,
  // failed edit and an obsolete high score joined to a new unrelated embedding.
  items.shift();
  rows.get(id(8)).embedding = vector(-1);
  t.mock.method(Item, "find", (filter, projection) => {
    assert.equal(filter.status, "ACTIVE");
    const kind = projection?.includes("imageIndexRevision") ? "image" : "text";
    return {
      populate: async () => items.filter((item) => filter._id.$in.includes(item._id) && item.status === filter.status)
        .map(({ revision, ...item }) => ({
          ...item, [kind + "IndexRevision"]: revision, [kind + "IndexStatus"]: item._id === id(6) ? "FAILED" : "SUCCEEDED",
        })),
      sort: () => ({ limit: () => ({ select: () => ({ lean: async () => [items.at(-1)] }) }) }),
    };
  });
  async function call(handler, q = "unrelated") {
    const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
    await handler({ query: { q, limit: "5" }, userId: id(20), file: { mimetype: "image/png", buffer: Buffer.alloc(1) } }, res);
    assert.doesNotMatch(JSON.stringify(res.body), /embedding|IndexRevision|IndexStatus|verificationAnswer|email|phone/);
    return res;
  }
  const image = await call(searchItemsByImage);
  assert.deepEqual(image.body.items.map((r) => r._id), [id(7)]);
  assert.equal(image.body.items[0].distance, 0.75);
  assert.deepEqual((await call(searchItems)).body.items.map((r) => r._id), [id(2), id(7)]);
  records.listSearchIndexes = () => cursor([]);
  assert.equal((await call(searchItemsByImage)).code, 503);
  const lexical = await call(searchItems, "bag");
  assert.equal(lexical.body.degraded, true);
  assert.equal(lexical.body.items.length, 1);
});
