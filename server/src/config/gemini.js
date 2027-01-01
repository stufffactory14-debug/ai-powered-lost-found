const { allowGemini } = require("./aiPolicy");
const sharp = require("sharp");
const { GoogleGenAI } = require("@google/genai");
const { setTimeout: delay } = require("node:timers/promises");

const EMBEDDING_MODEL = "gemini-embedding-2";
const EMBEDDING_DIMENSION = 3072;
const DEFAULT_TEXT_GENERATION_MODEL = "gemini-3.8-flash";

function getGeminiClient() {
  if (!allowGemini()) throw new Error("Gemini processing is disabled.");
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  return new GoogleGenAI({ apiKey });
}

const quotaUntil = new Map();

// One deadline covers both attempts, backoff and reading the response body.
async function request(method, { model, contents, config }, callerSignal) {
  if (Date.now() < quotaUntil.get(model)) {
    throw Object.assign(new Error("Gemini quota unavailable."), { status: 429, code: "QUOTA_COOLDOWN" });
  }
  const ai = getGeminiClient();
  const timeout = Number(process.env.GEMINI_TIMEOUT_MS) || 12000;
  const deadline = Date.now() + timeout;
  const timer = AbortSignal.timeout(timeout);
  const signal = callerSignal ? AbortSignal.any([timer, callerSignal]) : timer;
  signal.throwIfAborted();
  let onAbort;
  const cancelled = new Promise((_, reject) => {
    onAbort = () => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    for (let attempt = 1; ; attempt++) {
      signal.throwIfAborted();
      try {
        return await Promise.race([ai.models[method]({
          model, contents, config: { ...config, abortSignal: signal },
        }), cancelled]);
      } catch (error) {
        signal.throwIfAborted();
        const status = error?.status || error?.response?.status;
        if (status === 429) quotaUntil.set(model, Date.now() + 30000);
        const transient = status ? [408, 500, 502, 503, 504].includes(status)
          : ["ECONNRESET", "ETIMEDOUT", "EAI_AGAIN", "UND_ERR_SOCKET"].includes(error?.cause?.code || error?.code);
        if (!transient || attempt >= 2 || deadline - Date.now() < 1000) {
          console.warn("Gemini request failed.", status === 429 ? "QUOTA" : transient ? "TRANSIENT" : "REQUEST");
          throw error;
        }
        await delay(250 + Math.random() * 150, null, { signal });
      }
    }
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}

async function generateEmbedding(text, signal) {
  if (typeof text !== "string" || !text.trim()) {
    throw new Error("Embedding text must be a non-empty string.");
  }

  const response = await request("embedContent", {
    model: EMBEDDING_MODEL,
    contents: text,
    config: {
      outputDimensionality: EMBEDDING_DIMENSION,
    },
  }, signal);
  const values = response.embeddings?.[0]?.values;

  if (!Array.isArray(values) || values.length !== EMBEDDING_DIMENSION || !values.every(Number.isFinite)) {
    throw new Error(`Gemini returned an invalid embedding length: ${values?.length || 0}.`);
  }

  return values;
}

async function generateImageEmbedding(imageBuffer, mimeType, signal) {
  if (!Buffer.isBuffer(imageBuffer) || imageBuffer.length === 0) {
    throw new Error("Image data must be a non-empty buffer.");
  }

  if (typeof mimeType !== "string" || !mimeType.trim()) {
    throw new Error("Image MIME type is required.");
  }

  // Re-encode only the AI copy. Sharp strips EXIF, GPS, comments and profiles.
  const pixels = await sharp(imageBuffer, { failOn: "warning", limitInputPixels: 25_000_000 })
    .autoOrient().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
    .toBuffer();
  const response = await request("embedContent", {
    model: EMBEDDING_MODEL,
    contents: [{
      inlineData: {
        mimeType,
        data: pixels.toString("base64"),
      },
    }],
    config: {
      outputDimensionality: EMBEDDING_DIMENSION,
    },
  }, signal);
  const values = response.embeddings?.[0]?.values;

  if (!Array.isArray(values) || values.length !== EMBEDDING_DIMENSION || !values.every(Number.isFinite)) {
    throw new Error(`Gemini returned an invalid image embedding length: ${values?.length || 0}.`);
  }

  return values;
}

async function generateText({ model, contents, config }) {
  if (typeof contents !== "string" || !contents.trim()) {
    throw new Error("Gemini text prompt must be a non-empty string.");
  }

  const response = await request("generateContent", {
    model: model || process.env.GEMINI_CATEGORIZATION_MODEL || DEFAULT_TEXT_GENERATION_MODEL,
    contents,
    config,
  });

  if (typeof response.text !== "string" || !response.text.trim()) {
    throw new Error("Gemini returned an empty text response.");
  }

  return response.text;
}

module.exports = {
  DEFAULT_TEXT_GENERATION_MODEL,
  EMBEDDING_DIMENSION,
  EMBEDDING_MODEL,
  generateEmbedding,
  generateImageEmbedding,
  generateText,
};
