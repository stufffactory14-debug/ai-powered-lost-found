const { vectorProvider } = require("./vectorStore");

function invalid(name) {
  // Only the configuration key is safe to include in startup diagnostics.
  throw Object.assign(new Error("Invalid configuration"), { configKey: name });
}

function getJwtConfiguration(env = process.env) {
  const secret = env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret.trim()) < 32 || /^replace-with-|^your-|^(.)\1+$/i.test(secret.trim())) {
    invalid("JWT_SECRET");
  }
  const duration = /^([1-9]\d{0,6})(s|m|h|d|w)$/.exec(env.JWT_EXPIRES_IN);
  if (!duration) invalid("JWT_EXPIRES_IN");
  const seconds = Number(duration[1]) * { s: 1, m: 60, h: 3600, d: 86400, w: 604800 }[duration[2]];
  if (seconds > 30 * 86400) invalid("JWT_EXPIRES_IN");
  return { secret, expiresIn: seconds, algorithm: "HS256" };
}

function allowedOrigins(env = process.env) {
  const production = env.NODE_ENV === "production";
  const configured = env.CORS_ORIGINS?.trim() || (production ? "" : "http://localhost:5173,http://127.0.0.1:5173");
  return configured.split(",").map((value) => {
    const origin = value.trim();
    if (origin.includes("*") || !URL.canParse(origin)) invalid("CORS_ORIGINS");
    const url = new URL(origin);
    if (!["http:", "https:"].includes(url.protocol) || (production && url.protocol !== "https:")
      || url.origin !== origin.replace(/\/$/, "")) invalid("CORS_ORIGINS");
    return url.origin;
  });
}

function validateEnvironment(env = process.env) {
  const chroma = vectorProvider(env) === "chroma";
  if (env.RENDER === "true" && env.NODE_ENV !== "production") invalid("NODE_ENV");
  if (env.NODE_ENV && !["development", "test", "production"].includes(env.NODE_ENV)) invalid("NODE_ENV");
  if (env.AI_ENABLED !== undefined && !["true", "false"].includes(env.AI_ENABLED)) invalid("AI_ENABLED");
  getJwtConfiguration(env);
  allowedOrigins(env);
  if (!/^mongodb(?:\+srv)?:\/\/[^\s<>]+$/i.test(env.MONGODB_URI || "")) invalid("MONGODB_URI");
  if (env.PORT !== undefined && (!/^\d{1,5}$/.test(env.PORT) || Number(env.PORT) < 1 || Number(env.PORT) > 65535)) invalid("PORT");
  if (chroma && env.CHROMA_URL) {
    if (!URL.canParse(env.CHROMA_URL)) invalid("CHROMA_URL");
    const url = new URL(env.CHROMA_URL);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password
      || url.pathname !== "/" || url.search || url.hash) invalid("CHROMA_URL");
  }
  for (const key of ["GEMINI_TIMEOUT_MS", chroma ? "CHROMA_TIMEOUT_MS" : "ATLAS_VECTOR_TIMEOUT_MS"]) {
    if (env[key] !== undefined && (!/^\d+$/.test(env[key]) || Number(env[key]) < 500 || Number(env[key]) > 30000)) invalid(key);
  }
  if (env.NODE_ENV === "production") {
    for (const key of [...(chroma ? ["CHROMA_URL", "CHROMA_TEXT_COLLECTION"] : []),
      "CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"]) {
      if (!env[key]?.trim() || /^your-|^replace-with-/i.test(env[key])) invalid(key);
    }
  }
  for (const key of ["SEMANTIC_SEARCH_MAX_LIMIT", "SEMANTIC_SEARCH_DEFAULT_LIMIT", "IMAGE_SEARCH_MAX_LIMIT",
    "IMAGE_SEARCH_DEFAULT_LIMIT", "SEMANTIC_SEARCH_MAX_QUERY_LENGTH", "ITEM_INDEX_MAX_RETRIES"]) {
    const max = key.endsWith("_LENGTH") ? 2000 : key.endsWith("_RETRIES") ? 10 : 100;
    if (env[key] !== undefined && (!/^[1-9]\d*$/.test(env[key]) || Number(env[key]) > max)) invalid(key);
  }
  for (const key of ["SEMANTIC_SEARCH_MAX_DISTANCE", "IMAGE_SEARCH_MAX_DISTANCE"]) {
    if (env[key] !== undefined && (!/^(?:\d+\.?\d*|\.\d+)$/.test(env[key]) || !Number.isFinite(Number(env[key])))) invalid(key);
  }
}

module.exports = { allowedOrigins, getJwtConfiguration, validateEnvironment };
