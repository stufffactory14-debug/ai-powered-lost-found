// This suite exercises Chroma through mocked collections.
process.env.VECTOR_STORE_PROVIDER = "chroma";

const assert = require("node:assert/strict");
const { beforeEach, test } = require("node:test");
const mongoose = require("mongoose");
const Item = require("../src/models/Item");
const gemini = require("../src/config/gemini");
const chroma = require("../src/config/chroma");

process.env.ITEM_INDEX_MAX_RETRIES = "3";
const id = (n) => n.toString(16).padStart(24, "0");
const vector = Array(3072).fill(0.2);
let rows, text, image, calls, onScan, onEmbed, unavailable, lostAcknowledgement;
function report(n, extra = {}) {
  return {
    _id: new mongoose.Types.ObjectId(id(n)), title: "Fixture", description: "Private fixture",
    status: "ACTIVE", type: "FOUND", category: "Bags", location: "Old library", ...extra,
  };
}

// Keep real Mongoose projection/casting and the application indexing services.
// Substitute only the Mongo driver and provider calls, with no database connection.
function matches(row, filter) {
  return Object.entries(filter).every(([key, value]) => {
    if (key === "$or") return value.some((clause) => matches(row, clause));
    if (value?.$in) return value.$in.some((entry) => matches(row, { [key]: entry }));
    if (value?.$lte) return row[key] <= value.$lte;
    if (value?.$gt) return String(row[key]) > String(value.$gt);
    if (value instanceof RegExp) return value.test(row[key] || "");
    if (value == null) return row[key] == null;
    if (value instanceof Date) return +row[key] === +value;
    return String(row[key]) === String(value);
  });
}

Item.collection.countDocuments = async (filter) => rows.filter((r) => matches(r, filter)).length;
Item.collection.find = (filter, options) => ({
  toArray: async () => {
    const found = rows.filter((r) => matches(r, filter)).slice(0, options.limit);
    calls.mongoPage = Math.max(calls.mongoPage, found.length);
    return found.map((r) => Object.fromEntries(Object.entries(r).filter(([key]) => options.projection[key])));
  },
});
Item.collection.findOne = async (filter) => rows.find((r) => matches(r, filter)) || null;
Item.collection.updateOne = async (filter, update) => {
  calls.writes++;
  const row = rows.find((r) => matches(r, filter));
  if (!row) return { matchedCount: 0 };
  Object.assign(row, update.$set);
  for (const key of Object.keys(update.$unset || {})) delete row[key];
  return { matchedCount: 1 };
};

function collection(store) {
  return {
    count: async () => store.size,
    async get({ ids, offset, limit, include }) {
      if (unavailable) throw new Error("fixture outage");
      const selected = ids ? ids.filter((key) => store.has(key)) : [...store.keys()].slice(offset, offset + limit);
      calls.vectorPage = Math.max(calls.vectorPage, ids?.length || selected.length);
      if (!include.length) onScan?.();
      return {
        ids: selected, embeddings: selected.map((key) => store.get(key).values || vector),
        metadatas: selected.map((key) => store.get(key).metadata || {}),
      };
    },
    async add({ ids, embeddings, documents, metadatas }) {
      calls.adds++;
      assert.equal(store, text);
      assert.equal(ids.length, 1);
      assert.equal(store.has(ids[0]), false);
      store.set(ids[0], { values: embeddings[0], document: documents[0], metadata: metadatas[0] });
      if (lostAcknowledgement) throw new Error("Simulated transport failure after insert");
    },
  };
}
chroma.getExistingTextCollection = async () => collection(text);
chroma.getExistingImageCollection = async () => { calls.images++; return collection(image); };
chroma.getTextCollection = chroma.getImageCollection = gemini.generateImageEmbedding = () => {
  calls.unexpected++;
  throw new Error("Unexpected provider operation");
};
gemini.generateEmbedding = async () => {
  calls.gemini++;
  onEmbed?.();
  return vector;
};
const { diagnoseCoverage, reconcileText } = require("../src/services/indexCoverageService");
const { retryItemIndexing } = require("../src/services/itemIndexingService");
const { parseOptions } = require("./item-index-coverage");

beforeEach(() => {
  rows = [report(1)];
  text = new Map();
  image = new Map();
  calls = { gemini: 0, adds: 0, writes: 0, images: 0, unexpected: 0, mongoPage: 0, vectorPage: 0 };
  onScan = onEmbed = unavailable = lostAcknowledgement = null;
});

function noChanges() {
  assert.deepEqual([calls.gemini, calls.adds, calls.writes, calls.unexpected], [0, 0, 0, 0]);
}

test("coverage separates inactive, orphaned, missing, wrong-size, stale and blocked vectors", async () => {
  rows = [report(1, { imageUrl: "fixture" }), report(2, { textIndexRevision: 2, imageUrl: "fixture" }),
    report(3), report(4), report(5, { status: "RESOLVED" }), report(6, { textIndexStatus: "FAILED" })];
  text.set(id(1), {});
  text.set(id(2), { metadata: { revision: 1 } });
  text.set(id(3), { values: [1] });
  text.set(id(5), {});
  text.set(id(6), {});
  text.set("unknown-record", {});
  image.set(id(1), {});
  image.set(id(4), {});
  const result = await diagnoseCoverage();
  assert.equal(result.active, 5);
  assert.deepEqual(result.text, {
    expected: 5, valid: 1, missing: 1, staleRevisions: 1, invalidDimensions: 1, nonFinite: 0,
    blockedByStatus: 1, orphaned: 1, inactive: 1, withoutPhoto: 0, coveragePercent: 20,
  });
  assert.equal(result.image.expected, 2);
  assert.equal(result.image.valid, 1);
  assert.equal(result.image.missing, 1);
  assert.equal(result.image.withoutPhoto, 1);
  assert.equal(result.image.coveragePercent, 50);
  assert.doesNotMatch(JSON.stringify(result), /Private fixture|Old library/);
  noChanges();
});

test("dry-run is the default, malformed or duplicate flags cannot enable execution", async () => {
  assert.equal(parseOptions([]).execute, false);
  for (const option of ["--execute=true", "--batch-size=0", "--batch-size=51", "--batch-size=3x", "--write"]) {
    assert.throws(() => parseOptions([option]));
  }
  assert.throws(() => parseOptions(["--execute", "--execute"]));
  const result = await reconcileText();
  assert.equal(result.mode, "dry-run");
  assert.equal(result.selected, 1);
  assert.equal(result.batchSize, 5);
  assert.equal(calls.images, 0);
  noChanges();
});

test("only missing active legacy text is added once, with original location and no photo work", async () => {
  rows.push(report(2, { stateId: "in-19", cityId: "bengaluru", textIndexRevision: 2, imageUrl: "fixture" }),
    report(3), report(4, { status: "RESOLVED" }), report(5, { status: "HANDOVER_PENDING" }),
    report(6, { textIndexStatus: "PENDING" }), report(7, { textIndexStatus: "FAILED" }),
    report(8, { textIndexStatus: "SUCCEEDED" }), report(9, { textIndexRevision: 9 }));
  const existing = { metadata: { category: "Bags" } };
  text.set(id(3), existing);
  text.set(id(9), { values: [0] });
  const result = await reconcileText(parseOptions(["--execute"]));
  assert.equal(result.succeeded, 2);
  assert.equal(result.present, 2);
  assert.equal(text.get(id(3)), existing);
  assert.equal(text.get(id(1)).metadata.stateId, undefined);
  assert.equal(text.get(id(1)).metadata.cityId, undefined);
  assert.equal(text.get(id(1)).metadata.location, "Old library");
  assert.deepEqual(text.get(id(2)).metadata, {
    stateId: "in-19", cityId: "bengaluru", type: "FOUND", category: "Bags", location: "Old library", revision: 2,
  });
  assert.equal(text.get(id(2)).document, "Title: Fixture\nDescription: Private fixture");
  assert.equal(rows[1].textIndexStatus, "SUCCEEDED");
  assert.equal(rows[1].indexLeaseUntil, undefined);
  assert.equal((await reconcileText({ execute: true })).selected, 0);
  assert.deepEqual([calls.gemini, calls.adds, calls.images, calls.unexpected], [2, 2, 0, 0]);
  assert.equal((await reconcileText({ execute: true, includeSucceeded: true })).succeeded, 1);
  assert.ok(text.has(id(8)));
  assert.equal((await reconcileText({ execute: true, includeSucceeded: true })).selected, 0);
});

test("a competing edit, deletion or acceptance before locking prevents provider calls", async () => {
  rows.push(report(2), report(3));
  onScan = () => {
    rows[0].editRevision = 1;
    rows[1].status = "HANDOVER_PENDING";
    rows.pop();
  };
  const result = await reconcileText({ execute: true });
  assert.equal(result.conflicts, 3);
  assert.equal(calls.gemini, 0);
  assert.equal(calls.adds, 0);
});

test("a vector arriving after discovery is rechecked before Gemini", async () => {
  onScan = () => text.set(id(1), {});
  await reconcileText({ execute: true });
  assert.equal(calls.gemini, 0);
  assert.equal(calls.adds, 0);
});

test("lost lease or superseded revision during Gemini never publishes an old vector", async () => {
  onEmbed = () => Object.assign(rows[0], { textIndexRevision: 3, editRevision: 3, indexLeaseUntil: null });
  const result = await reconcileText({ execute: true });
  assert.equal(result.conflicts, 1);
  assert.equal(calls.adds, 0);
  assert.equal(rows[0].textIndexRevision, 3);
});

test("quota failure records retryable work and stops before spending another attempt", async () => {
  rows.push(report(2));
  onEmbed = () => { throw Object.assign(new Error("quota"), { status: 429 }); };
  const result = await reconcileText({ execute: true });
  assert.equal(result.stopped, "TEXT_INDEX_QUOTA");
  assert.equal(rows[0].textIndexStatus, "FAILED");
  assert.equal(rows[0].textIndexAttempts, 1);
  assert.equal(rows[1].textIndexStatus, undefined);
  assert.equal(calls.gemini, 1);
  assert.equal(calls.adds, 0);
});

test("unavailable Chroma cannot be interpreted as an empty collection", async () => {
  unavailable = true;
  await assert.rejects(reconcileText({ execute: true }), /outage/);
  noChanges();
});

test("normal recovery confirms an unacknowledged insert without regenerating text or a legacy photo", async (t) => {
  rows[0].imageUrl = "https://res.cloudinary.com/demo/image/upload/fixture.png";
  const download = t.mock.method(global, "fetch", async () => { throw new Error("Unexpected photo download"); });
  lostAcknowledgement = true;
  const first = await reconcileText({ execute: true });
  assert.equal(first.failed, 1);
  assert.equal(rows[0].textIndexOperation, "INSERT_MISSING");
  assert.equal(rows[0].textIndexStatus, "FAILED");
  const stored = text.get(id(1));
  assert.ok(stored);
  lostAcknowledgement = false;
  const recovered = await retryItemIndexing({ ...rows[0] });
  assert.equal(recovered.text.status, "SUCCEEDED");
  assert.equal(recovered.image.skipped, true);
  assert.equal(rows[0].imageIndexStatus, undefined);
  assert.equal(download.mock.callCount(), 0);
  assert.equal(text.get(id(1)), stored);
  assert.equal(calls.gemini, 1);
  assert.equal(calls.adds, 1);
  assert.equal(calls.unexpected, 0);
});

test("bounded reads, capped execution, leases and retry budgets", async () => {
  rows = Array.from({ length: 108 }, (_, i) => report(i + 1));
  for (let i = 1; i <= 101; i++) text.set(id(i), {});
  rows[101].indexLeaseUntil = new Date(Date.now() + 60000);
  rows[102].textIndexAttempts = 3;
  assert.equal((await diagnoseCoverage()).text.missing, 7);
  const dry = await reconcileText({ batchSize: 2 });
  assert.equal(dry.scanned, 108);
  assert.equal(dry.selected, 2);
  assert.equal(dry.busyOrExhausted, 2);
  noChanges();
  const result = await reconcileText(parseOptions(["--execute", "--batch-size=2"]));
  assert.equal(result.succeeded, 2);
  assert.equal(calls.adds, 2);
  assert.equal(calls.gemini, 2);
  assert.ok(calls.mongoPage <= 50 && calls.vectorPage <= 50);
});
