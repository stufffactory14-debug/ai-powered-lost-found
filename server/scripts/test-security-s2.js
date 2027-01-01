const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");
const { once } = require("node:events");
const { randomBytes } = require("node:crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const sharp = require("sharp");
const png = require("./fixture-image");
const { validateEnvironment, allowedOrigins } = require("../src/config/security");
const { validImage } = require("../src/services/imageValidation");

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = randomBytes(32).toString("hex");
process.env.JWT_EXPIRES_IN = "5m";
delete process.env.TRUSTED_PROXY_ADDRESSES;
delete process.env.CORS_ORIGINS;
for (const name of ["LOGIN", "SIGNUP", "TEXT_SEARCH", "IMAGE_SEARCH", "ITEM_CREATE", "ITEM_EDIT"]) {
  process.env[`RATE_LIMIT_${name}_MAX`] = "100";
}

// Use real Express routing, password hashing, token handling and image decoding.
// No dotenv, database connection, upload, or external AI call in this suite.
const User = require("../src/models/User");
const Item = require("../src/models/Item");
const owner = "100000000000000000000001";
const id = "200000000000000000000002";
const users = new Map();
let duplicate = false;
let providerCalls = 0;
let lookups = 0;
let stored;
User.collection.findOne = async ({ email }, options) => {
  lookups++;
  if (email === "failure@example.test") throw new Error("sensitive-fixture");
  const record = users.get(email);
  if (!record) return null;
  const copy = { ...record };
  if (options?.projection?.password === 0) delete copy.password;
  return copy;
};
User.collection.insertOne = async (record) => {
  if (duplicate) throw Object.assign(new Error("sensitive-fixture"), { code: 11000 });
  stored = record;
  users.set(record.email, record);
  return { acknowledged: true, insertedId: record._id };
};
Item.countDocuments = async () => 1;
Item.find = () => ({ populate: async () => [] });
Item.findOne = () => ({ lean: async () => null });

function unexpected() {
  providerCalls++;
  throw new Error("Unexpected provider call.");
}
Object.assign(require("../src/config/gemini"), {
  generateImageEmbedding: unexpected, generateEmbedding: unexpected, generateText: unexpected,
});
Object.assign(require("../src/config/cloudinary"), {
  isCloudinaryConfigured: () => true,
  cloudinary: { config: () => ({ cloud_name: "demo" }), uploader: { upload_stream: unexpected, destroy: unexpected } },
});

const app = require("../src/app")();
const { discardUnusedImage } = require("../src/services/reportImageService");
const { downloadImage } = require("../src/services/itemImageEmbeddingService");
let server;
let address;
before(async () => {
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  address = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => server.close());

function token(userId = owner, options = { expiresIn: "5m" }) {
  return jwt.sign({ userId }, process.env.JWT_SECRET, options);
}

function call(path, method = "GET", body, authorization = token()) {
  const headers = authorization ? { Authorization: "Bearer " + authorization } : {};
  if (body !== undefined && !(body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(body);
  }
  return fetch(address + path, { headers, method, body });
}

const account = {
  name: "Test Example", phone: "0000000000", email: "  TEST@Example.Test  ", password: "fixture only passphrase",
};

test("configuration rejects unsafe production settings and ambiguous expiry", () => {
  const config = {
    NODE_ENV: "production", VECTOR_STORE_PROVIDER: "chroma",
    JWT_SECRET: process.env.JWT_SECRET, JWT_EXPIRES_IN: "7d",
    CORS_ORIGINS: "https://frontend.example.test", MONGODB_URI: "mongodb://db.invalid/fixture",
    CLOUDINARY_CLOUD_NAME: "fixture", CLOUDINARY_API_KEY: "fixture", CLOUDINARY_API_SECRET: "fixture",
    GEMINI_API_KEY: "fixture", CHROMA_URL: "http://127.0.0.1:8000", CHROMA_TEXT_COLLECTION: "fixture",
  };
  assert.doesNotThrow(() => validateEnvironment(config));
  assert.ok(allowedOrigins({}).includes("http://localhost:5173"));
  for (const [name, value] of [
    ["JWT_SECRET", "short"], ["JWT_SECRET", "replace-with-a-long-random-secret"],
    ["JWT_EXPIRES_IN", "3600"], ["JWT_EXPIRES_IN", "0d"], ["JWT_EXPIRES_IN", "31d"],
    ["CORS_ORIGINS", ""], ["CORS_ORIGINS", "*"], ["CORS_ORIGINS", "http://frontend.example.test"],
    ["CORS_ORIGINS", "https://example.test/path"], ["PORT", "65536"], ["MONGODB_URI", ""],
    ["IMAGE_SEARCH_MAX_LIMIT", "10000"], ["CHROMA_URL", "file:///tmp"], ["CLOUDINARY_API_SECRET", ""],
  ]) assert.throws(() => validateEnvironment({ ...config, [name]: value }), { configKey: name });
});

test("health, CORS preflight, safe error responses and headers require no providers", async () => {
  const health = await call("/health", "GET", undefined, null);
  assert.deepEqual(await health.json(), { success: true, message: "Server is running" });
  assert.equal(health.headers.get("x-powered-by"), null);
  assert.equal(health.headers.get("x-content-type-options"), "nosniff");
  assert.equal(health.headers.get("cache-control"), "no-store");
  assert.match(health.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  const preflight = (origin) => fetch(address + "/items", { method: "OPTIONS", headers: {
    Origin: origin, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "authorization,content-type",
  } });
  const ok = await preflight("http://localhost:5173");
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get("access-control-allow-origin"), "http://localhost:5173");
  const denied = await preflight("https://untrusted.example.test");
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get("access-control-allow-origin"), null);
  const bad = await fetch(address + "/auth/login", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: '{"sensitive-fixture":',
  });
  assert.equal(bad.status, 400);
  assert.doesNotMatch(await bad.text(), /sensitive-fixture|stack|SyntaxError/);
  assert.equal((await call("/auth/login", "POST", { password: "x".repeat(33000) })).status, 413);
  assert.equal((await call("/unknown")).status, 404);
  assert.equal(providerCalls, 0);
});

test("invalid registration inputs, object operators and unexpected fields never reach MongoDB", async () => {
  const before = lookups;
  for (const fields of [
    { email: "test" }, { email: "a..b@example.test" }, { email: "a@-domain.test" },
    { email: { $ne: null } }, { password: ["array"] }, { phone: "letters" }, { name: " " },
    { name: "x".repeat(101) }, { password: "short" }, { password: "é".repeat(37) }, { isAdmin: true },
  ]) assert.equal((await call("/auth/signup", "POST", { ...account, ...fields })).status, 400);
  assert.equal((await call("/auth/login", "POST", { email: { $gt: "" }, password: "abc" })).status, 400);
  assert.equal(lookups, before);
});

test("safe signup and login, normalized duplicate handling, legacy short passwords and 72-byte limit", async () => {
  const result = await call("/auth/signup", "POST", account);
  assert.equal(result.status, 201);
  const session = await result.json();
  assert.equal(session.user.email, "test@example.test");
  assert.equal(session.user.password, undefined);
  assert.ok(await bcrypt.compare(account.password, stored.password));
  assert.equal(User.schema.path("password").options.select, false);
  assert.equal((await User.findOne({ email: session.user.email })).password, undefined);
  const claims = jwt.verify(session.token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
  assert.equal(claims.exp - claims.iat, 300);
  assert.deepEqual(Object.keys(claims).sort(), ["exp", "iat", "userId"]);
  assert.equal((await call("/auth/signup", "POST", account)).status, 409);
  duplicate = true;
  const race = await call("/auth/signup", "POST", { ...account, email: "race@example.test" });
  duplicate = false;
  assert.equal(race.status, 409);
  assert.doesNotMatch(await race.text(), /sensitive-fixture/);
  const login = (password) => call("/auth/login", "POST", { email: account.email, password });
  assert.equal((await login("wrong")).status, 401);
  assert.equal((await login("x".repeat(73))).status, 400);
  stored.password = await bcrypt.hash("old", 4);
  const legacy = await login("old");
  assert.equal(legacy.status, 200);
  assert.equal((await legacy.json()).user.password, undefined);
});

test("raw login errors stay out of logs and responses", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  const res = await call("/auth/login", "POST", { email: "failure@example.test", password: "fixture" });
  assert.equal(res.status, 500);
  assert.doesNotMatch(await res.text(), /sensitive-fixture|stack/);
  assert.ok(log.mock.calls.every(({ arguments: args }) => !String(args).includes("sensitive-fixture")));
});

test("protected routes require expiring HS256 tokens with a scalar ObjectId", async () => {
  for (const auth of [null, "invalid", token(owner, {}), token(owner, { expiresIn: -1 }),
    token(owner, { algorithm: "HS384", expiresIn: "5m" }), token({ $ne: null }), token("malformed")]) {
    assert.equal((await call("/items/stats", "GET", undefined, auth)).status, 401);
  }
  assert.equal((await call("/items/stats")).status, 200);
  assert.equal((await call("/claims/mine", "GET", undefined, null)).status, 401);
});

test("bad item, search, location, pagination, claim and handover inputs stop before providers", async () => {
  const item = { title: "Blue bag", type: "LOST", description: "Canvas", category: "Bags", location: "Library" };
  for (const path of ["/items?category[$ne]=x", "/items?location=a&location=b", "/items?status=RESOLVED",
    "/items?cityId=city", "/items?pageSize=51", "/items?cursor=invalid", "/items?city=a&stateId=bad",
    "/items/search?q=bag&limit=1e1", "/items/search?q=bag&limit=1&limit=2", "/items/search?q=" + "x".repeat(501),
    "/items/not-an-id", "/items/mine?userId=override", "/claims/mine?claimedBy=other", "/claims/invalid/handover"]) {
    assert.equal((await call(path)).status, 400, path);
  }
  for (const [path, body, method] of [
    ["/items", { ...item, title: "a".repeat(201) }], ["/items", { ...item, verificationQuestion: {} }],
    ["/items", { ...item, status: "RESOLVED" }], ["/items", { ...item, description: ["bad"] }],
    ["/items/" + id, { revision: 0, $set: {} }, "PATCH"],
    ["/items/" + id + "/status", { status: "ACTIVE" }, "PATCH"],
    ["/claims", { itemId: id, verificationAnswer: "a".repeat(501) }],
    ["/claims", { itemId: id, verificationAnswer: "answer", finderMessage: "also" }],
    ["/claims", { itemId: id, reportRevision: {}, verificationAnswer: "answer" }],
    ["/claims", { itemId: { $ne: "" }, verificationAnswer: "answer" }],
    ["/claims/" + id + "/clarification-request", { question: " " }],
    ["/claims/" + id + "/clarification-reply", { reply: "x".repeat(1001) }],
    ["/claims/" + id + "/review", { status: "ACCEPTED", userId: owner }, "PATCH"],
    ["/claims/" + id + "/confirm-receipt", { userId: owner }],
    ["/claims/" + id + "/contact-consent", { email: "other@example.test" }],
  ]) assert.equal((await call(path, method || "POST", body)).status, 400, path);
  assert.equal(providerCalls, 0);
});

test("all three upload paths reject corrupt, truncated and mismatched images before providers", async () => {
  const jpeg = await sharp(png).jpeg().toBuffer();
  assert.ok(await validImage(jpeg, "image/jpeg"));
  assert.ok(await validImage(png, "image/png"));
  const corrupt = Buffer.from(png);
  corrupt[65] ^= 1;
  for (const [bytes, mime] of [
    [jpeg, "image/png"], [png, "image/jpeg"], [png.subarray(0, 20), "image/png"],
    [corrupt, "image/png"], [Buffer.from("ffd8ff00ffd9", "hex"), "image/jpeg"], [png, "image/gif"],
  ]) {
    for (const [path, method] of [["/items", "POST"], ["/items/" + id, "PATCH"], ["/items/search/image", "POST"]]) {
      const form = new FormData();
      form.append("image", new Blob([bytes], { type: mime }), "photo.png");
      if (path === "/items") {
        for (const [k, v] of Object.entries({ title: "Bag", description: "Blue", category: "Bags", type: "FOUND", location: "Library" })) form.append(k, v);
      }
      if (method === "PATCH") form.append("revision", "0");
      assert.equal((await call(path, method, form)).status, 400, path);
    }
  }
  assert.equal(providerCalls, 0);
});

test("image search rejects oversized files and excessive decoded pixels before Gemini", async () => {
  const tooManyPixels = await sharp({ create: {
    width: 5001, height: 5000, channels: 3, background: "black",
  } }).png().toBuffer();
  assert.ok(tooManyPixels.length < 5 * 1024 * 1024);
  for (const bytes of [tooManyPixels, Buffer.alloc(5 * 1024 * 1024 + 1)]) {
    const form = new FormData();
    form.append("image", new Blob([bytes], { type: "image/png" }), "photo.png");
    const response = await call("/items/search/image", "POST", form);
    assert.equal(response.status, 400);
    assert.match((await response.json()).message, bytes === tooManyPixels ? /megapixels/ : /5 MB/);
  }
  assert.equal(providerCalls, 0);
});

test("Cloudinary downloads are bounded and cleanup refuses unowned or mismatched assets", async (t) => {
  const url = "https://res.cloudinary.com/demo/image/upload/v1/lost-and-found/fixture.png";
  const fetchMock = t.mock.method(global, "fetch", async () =>
    new Response(png, { headers: { "Content-Type": "image/png", "Content-Length": 6 * 1024 * 1024 } }));
  await assert.rejects(downloadImage(url));
  assert.equal(fetchMock.mock.calls[0].arguments[1].redirect, "error");
  await assert.rejects(downloadImage("https://other.example.test/photo.png"));
  await discardUnusedImage({ imageUrl: url, imagePublicId: "lost-and-found/other" });
  await discardUnusedImage({ imageUrl: url.replace("/demo/", "/other/"), imagePublicId: "lost-and-found/fixture" });
  assert.equal(providerCalls, 0);
});
