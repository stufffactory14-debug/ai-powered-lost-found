// This suite exercises Chroma through mocked collections.
process.env.VECTOR_STORE_PROVIDER = "chroma";

const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const { once } = require("node:events");
const { after, before, test } = require("node:test");
const express = require("express");
const jwt = require("jsonwebtoken");

for (const name of ["LOGIN", "SIGNUP", "TEXT_SEARCH", "IMAGE_SEARCH", "ITEM_CREATE"]) {
  process.env[`RATE_LIMIT_${name}_MAX`] = "1";
}
delete process.env.TRUSTED_PROXY_ADDRESSES;
process.env.JWT_SECRET = randomBytes(32).toString("hex");
process.env.JWT_EXPIRES_IN = "5m";

const ownerId = "000000000000000000000001";
const participantId = "000000000000000000000002";
const outsiderId = "000000000000000000000003";
const activeId = "100000000000000000000001";
const resolvedId = "100000000000000000000002";
const handoverId = "100000000000000000000003";
const items = [
  { _id: activeId, type: "FOUND", status: "ACTIVE", userId: ownerId },
  { _id: resolvedId, type: "LOST", status: "RESOLVED", userId: ownerId },
  { _id: handoverId, type: "FOUND", status: "HANDOVER_PENDING", userId: ownerId },
  { _id: "100000000000000000000004", type: "LOST", status: "ACTIVE", userId: outsiderId },
].map((item) => ({
  title: "Sample bag",
  description: "Canvas bag",
  verificationQuestion: "What is inside?",
  verificationAnswer: "Private fixture",
  textIndexStatus: "SUCCEEDED",
  ...item,
}));
const users = [];
const calls = { text: 0, image: 0, chroma: 0, categorize: 0, upload: 0, index: 0, userLookup: 0 };

function mock(moduleName, exports) {
  const filename = require.resolve(moduleName);
  require.cache[filename] = { id: filename, filename, loaded: true, exports };
}

function matches(record, filter) {
  return Object.entries(filter).every(([key, value]) => (
    value?.$in ? value.$in.includes(record[key]) : record[key] === value
  ));
}

function project(record, fields) {
  if (!record || !fields) return record;
  return Object.fromEntries(Object.entries(record).filter(([key]) => key === "_id" || fields.split(" ").includes(key)));
}

function itemQuery(records, fields, single = false) {
  let populate;
  const query = {
    sort: () => query,
    limit: () => query,
    select(value) { fields = value; return query; },
    populate(value) { populate = value; return query; },
    lean: () => query,
    then(resolve, reject) {
      const result = records.map((record) => {
        const item = { ...project(record, fields) };
        if (populate && item.userId) {
          item.userId = project({ _id: item.userId, name: "Report owner", email: "owner@example.test", phone: "0000000000", password: "Fixture hash" }, populate.select);
        }
        return item;
      });
      return Promise.resolve(single ? result[0] : result).then(resolve, reject);
    },
  };
  return query;
}

mock("../src/models/Item", {
  find: (filter, fields) => itemQuery(items.filter((item) => matches(item, filter)), fields),
  findById: (id, fields) => itemQuery(items.filter((item) => item._id === id), fields, true),
  countDocuments: async (filter) => items.filter((item) => matches(item, filter)).length,
  create: async (item) => ({ _id: "100000000000000000000005", ...item }),
  schema: { path: () => ({ enumValues: ["LOST", "FOUND"] }) },
});
mock("../src/models/Claim", {
  exists: async ({ itemId, claimedBy, status }) => [resolvedId, handoverId].includes(itemId) && claimedBy === participantId && status === "ACCEPTED",
});
mock("../src/models/User", {
  findOne: ({ email }) => {
    calls.userLookup++;
    const user = users.find((record) => record.email === email);
    const query = Promise.resolve(user);
    query.select = (fields) => { assert.equal(fields, "+password"); return query; };
    return query;
  },
  create: async (data) => { const user = { _id: ownerId, ...data }; users.push(user); return user; },
});
const embedding = Array(3072).fill(0.01);
mock("../src/config/gemini", {
  EMBEDDING_DIMENSION: embedding.length,
  generateEmbedding: async () => { calls.text++; return embedding; },
  generateImageEmbedding: async () => { calls.image++; return embedding; },
});
const collection = { async query() { calls.chroma++; return { ids: [[activeId, resolvedId, handoverId]], distances: [[0.1, 0.1, 0.1]] }; } };
mock("../src/config/chroma", { getExistingTextCollection: async () => collection, getExistingImageCollection: async () => collection });
mock("../src/services/itemCategorizationService", {
  ALLOWED_CATEGORIES: ["Bags"],
  categorizeItem: async () => { calls.categorize++; return { category: "Bags" }; },
});
mock("../src/services/itemIndexingService", {
  indexItem: async () => { calls.index++; return { text: { status: "SUCCEEDED" }, image: { status: "SUCCEEDED" } }; },
});
mock("../src/config/cloudinary", {
  isCloudinaryConfigured: () => true,
  cloudinary: { uploader: { upload_stream: (_, done) => ({ end() { calls.upload++; done(null, { secure_url: "https://example.test/photo.png" }); } }) } },
});

const { configureTrustProxy } = require("../src/middleware/rateLimit");
const app = express();
configureTrustProxy(app);
app.use(express.json());
app.use("/api/items", require("../src/routes/itemRoutes"));
app.use("/api/auth", require("../src/routes/authRoutes"));

let server;
before(async () => {
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
});
after(() => server?.close());

function request(path, options, userId) {
  const headers = new Headers(options?.headers);
  if (userId) headers.set("Authorization", `Bearer ${jwt.sign({ userId }, process.env.JWT_SECRET, { expiresIn: "5m" })}`);
  return fetch(`http://127.0.0.1:${server.address().port}/api${path}`, { ...options, headers });
}

async function assertLimited(response) {
  assert.equal(response.status, 429);
  assert.ok(Number(response.headers.get("Retry-After")) > 0);
  assert.ok(response.headers.get("RateLimit-Policy"));
  assert.equal((await response.json()).success, false);
}

test("anonymous listing uses an active-only public projection", async () => {
  const response = await request("/items");
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(body.items.map(({ _id }) => _id), [activeId, "100000000000000000000004"]);
  assert.deepEqual(body.items[0], {
    _id: activeId, title: "Sample bag", description: "Canvas bag", type: "FOUND", status: "ACTIVE",
    userId: { _id: ownerId, name: "Report owner" },
  });
  for (const status of ["RESOLVED", "HANDOVER_PENDING"]) {
    const rejected = await request(`/items?status=${status}`);
    assert.equal(rejected.status, 400);
    assert.equal((await rejected.json()).items, undefined);
  }
  assert.equal((await request("/items?status=ACTIVE&type=FOUND")).status, 200);
});

test("historical details remain private and signed-in claimants can read the question", async () => {
  for (const id of [resolvedId, handoverId]) {
    assert.equal((await request(`/items/${id}`)).status, 404);
    assert.equal((await request(`/items/${id}`, {}, outsiderId)).status, 404);
    for (const userId of [ownerId, participantId]) {
      const result = await request(`/items/${id}`, {}, userId);
      assert.equal(result.status, 200);
      assert.equal((await result.json()).item._id, id);
    }
  }
  const ownHistory = await request("/items/mine?status=RESOLVED", {}, ownerId);
  assert.deepEqual((await ownHistory.json()).items.map(({ _id }) => _id), [resolvedId]);
  const publicDetail = await request(`/items/${activeId}`);
  assert.equal((await publicDetail.json()).item.verificationQuestion, undefined);
  const claimantDetail = await request(`/items/${activeId}`, {}, participantId);
  const { item } = await claimantDetail.json();
  assert.equal(item.verificationQuestion, "What is inside?");
  assert.equal(item.verificationAnswer, undefined);
});

test("dashboard returns authenticated counts including resolved and excluding handover reports", async () => {
  assert.equal((await request("/items/stats")).status, 401);
  assert.equal((await request("/items/stats?userId=untrusted", {}, participantId)).status, 400);
  const response = await request("/items/stats", {}, participantId);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { success: true, counts: { lost: 2, found: 1, active: 0, resolved: 1 } });
  const owner = await request("/items/stats", {}, ownerId);
  assert.equal((await owner.json()).counts.active, 1);
});

test("registration and login work and only the allowed requests reach the user model", async () => {
  const credentials = { email: "account@example.test", password: "Test fixture password" };
  for (const [path, body, status] of [
    ["signup", { name: "Test account", phone: "0000000000", ...credentials }, 201],
    ["login", credentials, 200],
  ]) {
    const options = { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
    const response = await request(`/auth/${path}`, options);
    assert.equal(response.status, status);
    const session = await response.json();
    assert.ok(jwt.verify(session.token, process.env.JWT_SECRET).exp);
    assert.equal(session.user.password, undefined);
    const beforeLimit = calls.userLookup;
    await assertLimited(await request(`/auth/${path}`, options));
    assert.equal(calls.userLookup, beforeLimit);
  }
});

test("search and creation reject excess requests before uploads or providers", async () => {
  const textResult = await request("/items/search?q=canvas+bag");
  assert.equal(textResult.status, 200);
  const textItems = (await textResult.json()).items;
  assert.ok(textItems.some((item) => item._id === activeId));
  assert.ok(textItems.every((item) => item.status === "ACTIVE" && !item.verificationQuestion));
  assert.equal(calls.text, 1);
  await assertLimited(await request("/items/search?q=bag", { headers: { "X-Forwarded-For": "203.0.113.7" } }));
  assert.equal(calls.text, 1);
  assert.equal(calls.chroma, 1);

  const form = new FormData();
  form.append("image", new Blob([require("./fixture-image")], { type: "image/png" }), "fixture.png");
  const multipart = { method: "POST", body: form };
  const invalidMultipart = { method: "POST", headers: { "Content-Type": "multipart/form-data" }, body: "invalid" };
  assert.equal((await request("/items/search/image", multipart)).status, 401);
  const imageResult = await request("/items/search/image", multipart, participantId);
  assert.equal(imageResult.status, 200);
  assert.deepEqual((await imageResult.json()).items.map(({ _id }) => _id), [activeId]);
  await assertLimited(await request("/items/search/image", invalidMultipart, participantId));
  assert.equal(calls.image, 1);
  assert.equal(calls.chroma, 2);
  assert.equal((await request("/items/search/image", multipart, outsiderId)).status, 200);

  for (const [key, value] of Object.entries({ title: "Bag", description: "Canvas", type: "FOUND", category: "Bags", location: "Library" })) {
    form.append(key, value);
  }
  assert.equal((await request("/items", multipart, participantId)).status, 201);
  await assertLimited(await request("/items", invalidMultipart, participantId));
  assert.deepEqual([calls.categorize, calls.upload, calls.index], [1, 1, 1]);
});

test("proxy trust is opt-in and stops at the first untrusted address", async () => {
  process.env.TRUSTED_PROXY_ADDRESSES = "0.0.0.0/0";
  assert.throws(() => configureTrustProxy(app), /trusted IP addresses or CIDR ranges/);
  process.env.TRUSTED_PROXY_ADDRESSES = "127.0.0.1";
  configureTrustProxy(app);
  const forwarded = (chain) => request("/items/search?q=bag", { headers: { "X-Forwarded-For": chain } });
  assert.equal((await forwarded("203.0.113.7, 198.51.100.4")).status, 200);
  await assertLimited(await forwarded("203.0.113.8, 198.51.100.4"));
  assert.equal((await forwarded("203.0.113.7, 198.51.100.5")).status, 200);
});
