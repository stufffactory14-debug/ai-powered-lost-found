const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { generateEmbedding, generateImageEmbedding, generateText } = require("../src/config/gemini");
const { getExistingTextCollection } = require("../src/config/chroma");
const { chromaDeadline } = require("../src/services/providerDeadline");
const { validateEnvironment } = require("../src/config/security");

process.env.GEMINI_API_KEY = randomUUID();
process.env.CHROMA_URL = "http://localhost:8000";
process.env.CHROMA_TEXT_COLLECTION = "fixture";
process.env.GEMINI_TIMEOUT_MS = "3000";

function response(status) {
  const data = status === 200 ? { embeddings: [{ values: Array(3072).fill(0.01) }] }
    : { error: { code: status, message: "private fixture" } };
  return Response.json(data, { status });
}

// Exercise both installed SDKs without making any outbound connections.
function waitingFetch(t) {
  let aborted = false;
  t.mock.method(global, "fetch", (request, options) => new Promise((resolve, reject) => {
    const signal = options?.signal || request.signal;
    const timer = setTimeout(() => reject(new Error("transport was not cancelled")), 1500);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      aborted = true;
      reject(signal.reason);
    }, { once: true });
  }));
  return () => aborted;
}

test("deadlines are validated at startup", () => {
  const env = { MONGODB_URI: "mongodb://fixture.invalid/test", JWT_SECRET: randomUUID(), JWT_EXPIRES_IN: "1h" };
  for (const key of ["CHROMA_TIMEOUT_MS", "GEMINI_TIMEOUT_MS"]) {
    for (const value of ["0", "500ms", "30001"]) {
      assert.throws(() => validateEnvironment({ ...env, [key]: value }), (error) => error.configKey === key);
    }
  }
});

test("Gemini deadline aborts the actual SDK fetch and does not retry", async (t) => {
  const aborted = waitingFetch(t);
  process.env.GEMINI_TIMEOUT_MS = "500";
  try {
    await assert.rejects(generateEmbedding("fixture"), { name: "TimeoutError" });
    assert.equal(aborted(), true);
    assert.equal(global.fetch.mock.callCount(), 1);
  } finally {
    process.env.GEMINI_TIMEOUT_MS = "3000";
  }
});

test("client cancellation propagates through the image SDK", async (t) => {
  const aborted = waitingFetch(t);
  await assert.rejects(generateImageEmbedding(Buffer.from("fixture"), "image/png", AbortSignal.timeout(150)));
  assert.equal(aborted(), true);
  assert.equal(global.fetch.mock.callCount(), 1);
});

test("Chroma deadline cancels a stalled collection lookup", async (t) => {
  const aborted = waitingFetch(t);
  process.env.CHROMA_TIMEOUT_MS = "500";
  await assert.rejects(getExistingTextCollection(chromaDeadline()));
  assert.equal(aborted(), true);
});

test("temporary failures retry once, including a successful recovery", async (t) => {
  const statuses = [503, 200, 502, 503];
  t.mock.method(global, "fetch", async () => response(statuses.shift()));
  const values = await generateEmbedding("fixture");
  assert.equal(values.length, 3072);
  await assert.rejects(generateImageEmbedding(Buffer.from("fixture"), "image/png"), { status: 503 });
  assert.equal(global.fetch.mock.callCount(), 4);
});

test("network reset recovers, validation and authorization errors never retry", async (t) => {
  const statuses = [0, 200, 400, 401, 403];
  t.mock.method(global, "fetch", async () => {
    const status = statuses.shift();
    if (!status) throw new Error("fixture", { cause: { code: "ECONNRESET" } });
    return response(status);
  });
  assert.equal((await generateEmbedding("fixture")).length, 3072);
  for (const status of [400, 401, 403]) {
    await assert.rejects(generateText({ contents: "fixture" }), { status });
  }
  assert.equal(global.fetch.mock.callCount(), 5);
});

test("429 is not retried, a shared model cools down, diagnostics omit provider details", async (t) => {
  const log = t.mock.method(console, "warn", () => {});
  t.mock.method(global, "fetch", async () => response(429));
  await assert.rejects(generateEmbedding("fixture"), { status: 429 });
  await assert.rejects(generateImageEmbedding(Buffer.from("fixture"), "image/png"), { status: 429 });
  assert.equal(global.fetch.mock.callCount(), 1);
  assert.deepEqual(log.mock.calls.map((call) => call.arguments), [["Gemini request failed.", "QUOTA"]]);
});
