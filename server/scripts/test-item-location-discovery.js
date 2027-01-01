// This suite exercises Chroma through mocked collections.
process.env.VECTOR_STORE_PROVIDER = "chroma";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { parseReportLocation, parseLocationSelection } = require("../src/services/itemLocationService");

const itemId = (value) => value.toString(16).padStart(24, "0");
const createdAt = new Date("2026-10-01T12:00:00.000Z");
const requester = "requesting-user";
const local = { stateId: "in-19", cityId: "bengaluru" };
const otherCity = { stateId: "in-19", cityId: "mysuru" };
const otherState = { stateId: "in-16", cityId: "mumbai" };
const record = (id, fields) => ({
  _id: itemId(id), status: "ACTIVE", type: "FOUND", category: "Other",
  location: "Campus", description: "", userId: "report-owner", createdAt, ...fields,
});

const localBottle = record(1, { ...local, title: "Silver Water Bottle" });
const localBag = record(2, { ...local, title: "Canvas backpack", category: "Bags" });
const localOwn = record(3, { ...local, title: "Blue backpack", userId: requester });
const localPending = record(4, { ...local, title: "Canvas backpack", status: "HANDOVER_PENDING" });
const localResolved = record(5, { ...local, title: "Canvas backpack", status: "RESOLVED" });
const stateBag = record(6, { ...otherCity, title: "Canvas backpack", category: "Bags", type: "LOST" });
const remoteBag = record(7, { ...otherState, title: "Canvas backpack" });
const legacy = record(8, { title: "Canvas backpack", location: "Old library, Bengaluru" });
const batch = Array.from({ length: 53 }, (_, offset) => record(offset + 100, {
  title: "Keyring [batch]", createdAt: offset ? createdAt : new Date("2026-10-02T12:00:00.000Z"),
}));
const data = [localBottle, localBag, localOwn, localPending, localResolved, stateBag, remoteBag, legacy, ...batch];
let createdReport;
const vector = Array(3072).fill(0.01);
const vectorMatches = [
  [remoteBag, 0.01], [legacy, 0.02], [stateBag, 0.03], [localResolved, 0.04],
  [localPending, 0.05], [localBag, 0.1], [localOwn, 0.12], [localBottle, 1.2],
];

function mock(moduleName, exports) {
  const filename = require.resolve(moduleName);
  require.cache[filename] = { id: filename, filename, loaded: true, exports };
}

function matches(item, filter) {
  return Object.entries(filter).every(([key, expected]) => {
    if (key === "$or") return expected.some((clause) => matches(item, clause));
    if (key === "$and") return expected.every((clause) => matches(item, clause));
    if (expected?.$in) return expected.$in.includes(item[key]);
    if (expected?.$lt) return item[key] < expected.$lt;
    if (expected?.$eq) return item[key] === expected.$eq;
    if (expected instanceof RegExp) return expected.test(item[key]);
    if (expected instanceof Date) return +item[key] === +expected;
    return item[key] === expected;
  });
}

function itemQuery(rows, fields = "") {
  const query = {
    sort(order) {
      rows.sort((left, right) => {
        for (const [key, direction] of Object.entries(order)) {
          if (left[key] < right[key]) return -direction;
          if (left[key] > right[key]) return direction;
        }
        return 0;
      });
      return query;
    },
    limit(size) { rows = rows.slice(0, size); return query; },
    select(value) { fields = value; return query; },
    populate({ select }) { assert.equal(select, "name"); return query; },
    lean() { return query; },
    then(resolve, reject) {
      const projection = fields.split(" ");
      return Promise.resolve(rows.map((row) => Object.fromEntries(
        Object.entries(row).filter(([key]) => projection.includes(key)),
      ))).then(resolve, reject);
    },
  };
  return query;
}

let providerCalls = 0;
let outage;
let lastVectorQuery;
let textUpsert;
function collection() {
  return {
    async query(options) {
      if (outage === "chroma") throw new Error("private fixture");
      lastVectorQuery = options;
      const nearest = vectorMatches.filter(([item]) => !options.where || matches(item, options.where)).slice(0, options.nResults);
      return {
        ids: [nearest.map(([item]) => item._id)],
        distances: [nearest.map(([, distance]) => distance)],
        metadatas: [nearest.map(([, , metadata]) => metadata)],
      };
    },
    async upsert(payload) { textUpsert = payload; },
  };
}
mock("../src/models/Item", {
  find: (filter, fields) => {
    if (outage === "database") throw new Error("private fixture");
    return itemQuery(data.filter((item) => matches(item, filter)), fields);
  },
  create: async (report) => { createdReport = { _id: itemId(999), ...report }; return createdReport; },
  schema: { path: () => ({ enumValues: ["FOUND", "LOST"] }) },
});
mock("../src/config/gemini", {
  EMBEDDING_DIMENSION: 3072,
  generateEmbedding: async () => {
    providerCalls++;
    if (outage === "gemini") throw new Error("private fixture");
    return vector;
  },
  generateImageEmbedding: async () => { providerCalls++; return vector; },
});
mock("../src/config/chroma", { getExistingTextCollection: collection, getTextCollection: collection, getExistingImageCollection: collection });
mock("../src/services/itemIndexingService", {
  indexItem: async () => ({ text: { status: "SUCCEEDED" }, image: { status: "NOT_APPLICABLE" } }),
});
mock("../src/services/itemCategorizationService", { ALLOWED_CATEGORIES: ["Bags"], categorizeItem: async () => ({ category: "Bags" }) });

const { createItem, getItems, searchItems, searchItemsByImage } = require("../src/controllers/itemController");
const { indexItemText } = require("../src/services/itemEmbeddingService");

async function call(handler, options = {}) {
  const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  await handler({ query: {}, userId: requester, ...options }, res);
  return res;
}

const ids = (body) => body.items.map((item) => item._id);
const image = { mimetype: "image/png", buffer: Buffer.from("fixture") };
const bangalore = { stateId: "in-19", city: "Bangalore" };
const cityWhere = { $and: [{ stateId: { $eq: local.stateId } }, { cityId: { $eq: local.cityId } }] };

test("catalog aliases, manual names and legacy text normalize consistently", () => {
  assert.deepEqual(parseLocationSelection(bangalore).fields, local);
  assert.deepEqual(parseLocationSelection(local).fields, local);
  assert.equal(parseLocationSelection(bangalore).city, "Bengaluru");
  assert.equal(parseLocationSelection({ stateId: "in-19", city: "  Nóva   Town " }).fields.cityId, "nova-town");
  assert.equal(parseLocationSelection({ stateId: "in-19", city: "नोवा नगर" }).fields.cityId, "नोवा-नगर");
  assert.equal(parseLocationSelection({ stateId: "in-34", city: "Aurangabad" }).fields.cityId, "aurangabad");
  assert.deepEqual(parseReportLocation({ location: "Legacy area" }).fields, { location: "Legacy area" });
  assert.ok(parseReportLocation({ ...bangalore, area: "  " }).error);
});

test("new reports derive their display location and ignore client-supplied identifiers", async () => {
  const result = await call(createItem, { body: {
    ...bangalore, area: "Library gate", type: "FOUND", title: "Backpack", description: "Canvas", category: "Bags",
    cityId: "forged", state: "forged", location: "forged",
  } });
  assert.equal(result.statusCode, 201);
  assert.equal(createdReport.location, "Library gate, Bengaluru, Karnataka");
  assert.equal(createdReport.cityId, local.cityId);
  assert.equal(createdReport.userId, requester);
  await indexItemText(createdReport);
  assert.equal(textUpsert.metadatas[0].stateId, local.stateId);
  assert.equal(textUpsert.metadatas[0].cityId, local.cityId);
  assert.equal(textUpsert.ids[0], createdReport._id);
});

test("browse intersects state, city, category and type; All Locations keeps legacy active reports", async () => {
  const city = await call(getItems, { query: { ...bangalore, category: "Bags", type: "FOUND" } });
  assert.deepEqual(ids(city.body), [localBag._id]);
  const state = await call(getItems, { query: { stateId: local.stateId, category: "Bags" } });
  assert.deepEqual(ids(state.body), [stateBag._id, localBag._id]);
  const all = await call(getItems, { query: { q: "Canvas backpack" } });
  assert.ok(ids(all.body).includes(legacy._id));
  assert.ok(ids(all.body).includes(remoteBag._id));
  assert.ok(all.body.items.every((item) => item.status === "ACTIVE"));
});

test("browse paginates deterministic timestamp ties, caps page size and treats keywords literally", async () => {
  const first = await call(getItems, { query: { q: "[batch]" } });
  assert.equal(first.body.items.length, 20);
  assert.equal(first.body.items[0]._id, batch[0]._id);
  assert.equal(first.body.items[1]._id, batch.at(-1)._id);
  assert.equal(first.body.pagination.pageSize, 20);
  assert.equal(first.body.pagination.hasMore, true);
  const second = await call(getItems, { query: { q: "[batch]", cursor: first.body.pagination.nextCursor } });
  const third = await call(getItems, { query: { q: "[batch]", cursor: second.body.pagination.nextCursor } });
  assert.equal(second.body.items.length, 20);
  assert.equal(third.body.items.length, 13);
  assert.deepEqual(third.body.pagination, { pageSize: 20, hasMore: false, nextCursor: null });
  assert.equal(new Set([...ids(first.body), ...ids(second.body), ...ids(third.body)]).size, 53);
  const max = await call(getItems, { query: { pageSize: "50", q: "batch" } });
  assert.equal(max.body.items.length, 50);
  for (const query of [{ pageSize: "51" }, { pageSize: "0" }, { cursor: "bad" }, { q: ["bag"] }]) {
    assert.equal((await call(getItems, { query })).statusCode, 400);
  }
});

test("invalid location filters fail before AI provider calls", async () => {
  const before = providerCalls;
  for (const invalid of [{ city: "Mumbai" }, { cityId: "mumbai" }, { stateId: "in-00" }, { ...bangalore, city: ["Bangalore"] }, { ...bangalore, city: "$ne" }, { ...local, cityId: "Bengaluru" }]) {
    assert.equal((await call(getItems, { query: invalid })).statusCode, 400);
    assert.equal((await call(searchItems, { query: { ...invalid, q: "bag" } })).statusCode, 400);
    assert.equal((await call(searchItemsByImage, { query: invalid, file: image })).statusCode, 400);
  }
  assert.equal(providerCalls, before);
});

test("semantic matching prefilters before ranking and fuzzy candidates respect the same city", async () => {
  const semantic = await call(searchItems, { query: { ...bangalore, q: "something for carrying papers", limit: "5" } });
  assert.deepEqual(lastVectorQuery.where, cityWhere);
  assert.deepEqual(ids(semantic.body), [localBag._id, localOwn._id]);
  const fuzzy = await call(searchItems, { query: { ...bangalore, q: "botle", limit: "5" } });
  assert.equal(fuzzy.body.items[0]._id, localBottle._id);
  assert.ok(fuzzy.body.items.every((item) => item.cityId === local.cityId && item.status === "ACTIVE"));
  const global = await call(searchItems, { query: { q: "something for carrying papers" } });
  assert.equal(lastVectorQuery.where, undefined);
  assert.ok(ids(global.body).includes(legacy._id));
});

test("one bounded text query finds eligible local matches beyond inactive, stale and failed vectors", async () => {
  const extra = [
    record(20, { ...local, category: "Bags", status: "RESOLVED" }),
    record(21, { ...local, category: "Bags", status: "HANDOVER_PENDING" }),
    record(22, { ...local, category: "Bags", textIndexRevision: "new", textIndexStatus: "SUCCEEDED" }),
    record(23, { ...local, category: "Bags", textIndexStatus: "FAILED" }),
    record(24, { ...local, category: "Bags", textIndexRevision: "current", textIndexStatus: "SUCCEEDED",
      verificationAnswer: "private", verificationQuestion: "private", email: "private", phone: "private" }),
  ];
  data.push(...extra);
  vectorMatches.unshift(...extra.map((entry, i) => [entry, 0.01 * (i + 1), { revision: i === 4 ? "current" : "old" }]));
  try {
    const before = providerCalls;
    const query = { ...bangalore, category: "Bags", q: "something for carrying papers", limit: "1" };
    const result = await call(searchItems, { query });
    assert.equal(providerCalls, before + 1);
    assert.equal(lastVectorQuery.nResults, 6);
    assert.deepEqual(lastVectorQuery.where, { $and: [...cityWhere.$and, { category: { $eq: "Bags" } }] });
    assert.deepEqual(ids(result.body), [extra[4]._id]);
    assert.equal(result.body.items[0].distance, 0.05);
    assert.doesNotMatch(JSON.stringify(result.body), /private|textIndex|verification|email|phone/);
    const two = await call(searchItems, { query: { ...query, limit: "2" } });
    assert.deepEqual(ids(two.body), [extra[4]._id, localBag._id]);
    const five = await call(searchItems, { query: { ...query, limit: "5" } });
    assert.equal(lastVectorQuery.nResults, 10);
    assert.deepEqual(ids(five.body), [extra[4]._id, localBag._id]);
  } finally {
    data.splice(-extra.length);
    vectorMatches.splice(0, extra.length);
  }
});

test("image matching prefilters city and state, excludes inactive and self-owned records, and keeps global legacy matches", async () => {
  const city = await call(searchItemsByImage, { file: image, query: bangalore });
  assert.deepEqual(lastVectorQuery.where, cityWhere);
  assert.equal(lastVectorQuery.nResults, 20);
  assert.deepEqual(ids(city.body), [localBag._id]);
  const before = providerCalls;
  const limited = await call(searchItemsByImage, { file: image, query: { ...bangalore, limit: "1" } });
  assert.equal(providerCalls, before + 1);
  assert.equal(lastVectorQuery.nResults, 6);
  assert.deepEqual(ids(limited.body), [localBag._id]);
  const bags = await call(searchItemsByImage, { file: image, query: { ...bangalore, category: "Bags" } });
  assert.deepEqual(lastVectorQuery.where, { $and: [...cityWhere.$and, { category: { $eq: "Bags" } }] });
  assert.deepEqual(ids(bags.body), [localBag._id]);
  const other = await call(searchItemsByImage, { file: image, query: { ...bangalore, category: "Other" } });
  assert.deepEqual(ids(other.body), []);
  const state = await call(searchItemsByImage, { file: image, query: { stateId: local.stateId } });
  assert.deepEqual(lastVectorQuery.where, { stateId: { $eq: local.stateId } });
  assert.deepEqual(ids(state.body), [stateBag._id, localBag._id]);
  const all = await call(searchItemsByImage, { file: image });
  assert.equal(lastVectorQuery.where, undefined);
  assert.deepEqual(ids(all.body), [remoteBag._id, legacy._id, stateBag._id, localBag._id]);
});

test("Gemini and Chroma outages retain scoped, public typo matches without distances", async () => {
  const query = { ...bangalore, category: "Bags", q: "backpak" };
  try {
    for (outage of ["gemini", "chroma"]) {
      const result = await call(searchItems, { query });
      assert.equal(result.statusCode, 200);
      assert.equal(result.body.degraded, true);
      assert.equal(result.body.searchMode, "lexical");
      assert.deepEqual(ids(result.body), [localBag._id]);
      for (const field of ["distance", "userId", "verificationQuestion", "verificationAnswer", "email", "phone"]) {
        assert.equal(result.body.items[0][field], undefined);
      }
      const empty = await call(searchItems, { query: { ...query, q: "zzzx" } });
      assert.equal(empty.body.degraded, true);
      assert.deepEqual(empty.body.items, []);
      const substitution = await call(searchItems, { query: { ...bangalore, q: "battle" } });
      assert.equal(substitution.body.degraded, true);
      assert.deepEqual(substitution.body.items, []);
    }
    outage = "database";
    const failed = await call(searchItems, { query });
    assert.equal(failed.statusCode, 503);
    assert.equal(failed.body.items, undefined);
    assert.doesNotMatch(JSON.stringify(failed.body), /private fixture/);
  } finally {
    outage = undefined;
  }
  const restored = await call(searchItems, { query });
  assert.equal(restored.body.degraded, undefined);
  assert.deepEqual(ids(restored.body), [localBag._id]);
  assert.equal(restored.body.items[0].distance, 0.1);
});
