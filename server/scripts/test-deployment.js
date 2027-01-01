const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");
const { once } = require("node:events");
const { randomBytes } = require("node:crypto");
const png = require("./fixture-image");
const { validateEnvironment } = require("../src/config/security");
const User = require("../src/models/User");
const Item = require("../src/models/Item");
const Claim = require("../src/models/Claim");

const password = randomBytes(16).toString("hex");
const credentials = { email: "member@example.org", password };
Object.assign(process.env, {
  NODE_ENV: "production", CORS_ORIGINS: "https://app.example.test",
  JWT_SECRET: randomBytes(32).toString("hex"), JWT_EXPIRES_IN: "5m",
  GEMINI_API_KEY: "fixture",
});
delete process.env.TRUSTED_PROXY_ADDRESSES;
delete process.env.AI_ENABLED;

// Real HTTP middleware and JWT handling, with in-memory database and provider fixtures.
let account;
User.collection.findOne = async ({ email }) => account?.email === email ? account : null;
User.collection.insertOne = async (record) => {
  account = record;
  return { acknowledged: true, insertedId: record._id };
};

let saved;
Item.create = async (fields) => {
  saved = new Item(fields);
  await saved.validate();
  return saved;
};
Item.findOne = ({ userId }) => ({
  lean: async () => String(saved.userId) === userId ? saved.toObject() : null,
});
Claim.exists = async () => false;
Item.findOneAndUpdate = async (_, update) => {
  saved.set(update.$set);
  await saved.validate();
  return saved;
};
Item.find = (filter) => {
  assert.equal(filter.status, "ACTIVE");
  return {
    sort() { return this; },
    limit() { return this; },
    select() { return this; },
    lean: async () => [{ _id: saved._id, title: saved.title, status: "ACTIVE" }],
  };
};
require("../src/config/cloudinary").isCloudinaryConfigured = () => true;
require("../src/services/reportImageService").uploadImage = async (buffer) => {
  assert.deepEqual(buffer, png);
  return { imageUrl: "https://res.cloudinary.com/fixture/image/upload/object.png" };
};

const gemini = require("../src/config/gemini");
const sdkEmbedding = gemini.generateEmbedding;
let calls = 0;
function unexpectedCall() {
  calls++;
  throw new Error("Unexpected production AI call");
}
let provider = unexpectedCall;
Object.assign(gemini, {
  generateEmbedding: (text) => provider(text), generateImageEmbedding: (bytes) => provider(bytes),
  generateText: (prompt) => provider(prompt),
});
const writes = [];
const queries = [];
const collection = (kind) => () => ({
  async upsert(record) { writes.push({ kind, id: record.ids[0] }); },
  async query() {
    queries.push(kind);
    return { ids: [[]], distances: [[]], metadatas: [[]] };
  },
});
Object.assign(require("../src/config/vectorStore"), {
  getTextCollection: collection("text"), getExistingTextCollection: collection("text"),
  getImageCollection: collection("image"), getExistingImageCollection: collection("image"),
});
const app = require("../src/app")();
let server, url, token;
before(async () => {
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  url = "http://127.0.0.1:" + server.address().port + "/api";
});
after(() => server.close());

function request(path, body, session, method = body ? "POST" : "GET") {
  const headers = {};
  if (session) headers.Authorization = "Bearer " + session;
  if (body && !(body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(body);
  }
  return fetch(url + path, { method, body, headers });
}

test("production starts without demo settings or an AI key and denies direct SDK use", async () => {
  assert.throws(() => validateEnvironment({ RENDER: "true" }), { configKey: "NODE_ENV" });
  validateEnvironment({
    RENDER: "true", NODE_ENV: "production", JWT_SECRET: process.env.JWT_SECRET,
    JWT_EXPIRES_IN: "1h", CORS_ORIGINS: process.env.CORS_ORIGINS,
    MONGODB_URI: "mongodb://fixture.invalid/app", CLOUDINARY_CLOUD_NAME: "fixture",
    CLOUDINARY_API_KEY: "fixture", CLOUDINARY_API_SECRET: "fixture",
  });
  await assert.rejects(sdkEmbedding("fixture"), /disabled/);
});

test("regular signup, duplicate detection, login and protected reads", async () => {
  assert.equal((await request("/health")).status, 200);
  for (const path of ["/items", "/items/search?q=wallet", "/items/locations", "/claims/mine"]) {
    assert.equal((await request(path)).status, 401);
  }
  const registration = { ...credentials, name: "Fixture", phone: "0000000000" };
  const created = await request("/auth/signup", registration);
  assert.equal(created.status, 201);
  const data = await created.json();
  assert.equal(data.user.password, undefined);
  assert.equal((await request("/items/locations", undefined, data.token)).status, 200);
  assert.equal((await request("/auth/signup", registration)).status, 409);
  assert.equal((await request("/auth/login", { ...credentials, password: "incorrect" })).status, 401);
  const login = await request("/auth/login", credentials);
  assert.equal(login.status, 200);
  token = (await login.json()).token;
  assert.equal((await request("/items/locations", undefined, token)).status, 200);
});

test("free-form reports, photo upload, edits and fuzzy searches work without public AI calls", async () => {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    title: "Violet umbrella", description: "A wooden handle with a star",
    category: "Other", type: "FOUND", location: "Park", verificationQuestion: "What pattern?",
  })) form.append(key, value);
  form.append("image", new Blob([png], { type: "image/png" }), "object.png");
  const response = await request("/items", form, token);
  assert.equal(response.status, 201);
  const data = await response.json();
  assert.equal(data.item.category, "Other");
  assert.ok(data.item.imageUrl);
  assert.equal(data.indexing.text.status, "SKIPPED");
  assert.equal(data.indexing.image.status, "SKIPPED");
  assert.doesNotMatch(data.message, /recovery/);
  const edit = await request("/items/" + data.item._id, { revision: 0, title: "Violet bottle" }, token, "PATCH");
  assert.equal(edit.status, 200);
  assert.doesNotMatch((await edit.json()).message, /recovery/);
  assert.equal(saved.textIndexStatus, "SKIPPED");
  const search = await request("/items/search?q=violet%20botle", undefined, token);
  assert.equal(search.status, 200);
  const result = await search.json();
  assert.equal(result.searchMode, "lexical");
  assert.equal(result.items[0].title, "Violet bottle");
  const photo = new FormData();
  photo.append("image", new Blob([png], { type: "image/png" }), "object.png");
  const match = await request("/items/search/image", photo, token);
  assert.equal(match.status, 503);
  assert.match((await match.json()).message, /description/);
  const { retryItemIndexing } = require("../src/services/itemIndexingService");
  const retry = await retryItemIndexing({ textIndexStatus: "FAILED", imageIndexStatus: "PENDING" });
  assert.ok(retry.text.skipped && retry.image.skipped);
  assert.equal(calls, 0);
});

test("a registered production user can opt in, with private fields excluded and local fallback", async (t) => {
  process.env.AI_ENABLED = "true";
  t.after(() => { delete process.env.AI_ENABLED; });
  const inputs = [];
  const embedding = Array(3072).fill(0.01);
  const localFetch = global.fetch;
  t.mock.method(global, "fetch", async (url, options) => {
    if (String(url).startsWith("https://res.cloudinary.com/fixture/")) {
      return new Response(png, { headers: { "content-type": "image/png" } });
    }
    assert.ok(String(url).startsWith("http://127.0.0.1:"));
    return localFetch(url, options);
  });
  t.mock.method(Item, "updateOne", async () => ({ matchedCount: 1 }));
  t.mock.method(Item, "exists", async () => true);
  // The app imports SDK functions at startup. Replace their test implementation.
  provider = (input) => {
    inputs.push(input);
    if (input.contents) return '{"category":"Bags"}';
    if (input === "outage") throw new Error("unavailable");
    return embedding;
  };
  const form = new FormData();
  for (const [field, value] of Object.entries({
    title: "Canvas bag", description: "Green and striped", category: "Other",
    aiConfirmed: "true", location: "Private location", verificationQuestion: "Private question", type: "FOUND",
  })) form.append(field, value);
  form.append("image", new Blob([png], { type: "image/png" }), "item.png");
  const created = await request("/items", form, token);
  assert.equal(created.status, 201);
  const { item, indexing } = await created.json();
  assert.equal(item.category, "Bags");
  assert.equal(item.textAIConfirmed, undefined);
  assert.equal(indexing.text.status, "SUCCEEDED");
  assert.equal(indexing.image.status, "SUCCEEDED");
  assert.deepEqual(writes, [{ kind: "text", id: item._id }, { kind: "image", id: item._id }]);
  assert.match(inputs[0].contents, /Canvas bag/);
  assert.doesNotMatch(inputs[0].contents, /Private|member@/);
  assert.equal(inputs[1], "Title: Canvas bag\nDescription: Green and striped");
  assert.deepEqual(inputs[2], png);

  const text = await request("/items/search?q=handbag&aiConfirmed=true", undefined, token);
  assert.equal(text.status, 200);
  const photo = new FormData();
  photo.append("image", new Blob([png], { type: "image/png" }), "object.png");
  assert.equal((await request("/items/search/image", photo, token)).status, 400);
  photo.append("aiConfirmed", "true");
  assert.equal((await request("/items/search/image", photo, token)).status, 200);
  assert.deepEqual(queries, ["text", "image"]);

  const outage = await request("/items/search?q=outage&aiConfirmed=true", undefined, token);
  assert.equal((await outage.json()).degraded, true);
  const before = inputs.length;
  for (const q of ["bag member@example.org", "phone +91 12345 67890", "passport", "my password"]) {
    const response = await request("/items/search?q=" + encodeURIComponent(q) + "&aiConfirmed=true", undefined, token);
    assert.equal((await response.json()).searchMode, "lexical");
  }
  const edit = await request("/items/" + item._id, {
    title: "Bag", description: "Contact member@example.org", revision: 0, aiConfirmed: true,
  }, token, "PATCH");
  assert.equal(edit.status, 200);
  assert.equal(saved.textIndexStatus, "SKIPPED");
  process.env.AI_ENABLED = "false";
  const local = await request("/items/search?q=bag&aiConfirmed=true", undefined, token);
  assert.equal((await local.json()).searchMode, "lexical");
  assert.equal(inputs.length, before);
});
