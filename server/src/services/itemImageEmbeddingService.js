const {
  EMBEDDING_DIMENSION,
  generateImageEmbedding,
} = require("../config/gemini");
const { getImageCollection } = require("../config/vectorStore");
const { vectorMetadata } = require("./itemLocationService");
const { vectorDeadline } = require("./providerDeadline");

const { ALLOWED_IMAGE_MIME_TYPES, MAX_IMAGE_BYTES, validImage } = require("./imageValidation");

function validateImageUrl(imageUrl) {
  if (typeof imageUrl !== "string" || !imageUrl.trim()) {
    throw new Error("Image URL must be a non-empty string.");
  }

  let url;
  try {
    url = new URL(imageUrl);
  } catch {
    throw new Error("Image URL is invalid.");
  }

  if (url.origin !== "https://res.cloudinary.com" || url.username || url.password
    || !/^\/[\w-]+\/image\/upload\//.test(url.pathname)) {
    throw new Error("Image URL must be a Cloudinary HTTPS image upload URL.");
  }

  return url;
}

async function downloadImage(imageUrl) {
  const url = validateImageUrl(imageUrl);
  let response;

  try {
    response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15_000) });
  } catch {
    throw new Error("Image download failed.");
  }
  const mimeType = (response.headers.get("content-type") || "").split(";", 1)[0].trim().toLowerCase();
  if (!response.ok || !response.body || !ALLOWED_IMAGE_MIME_TYPES.includes(mimeType)
    || Number(response.headers.get("content-length")) > MAX_IMAGE_BYTES) {
    await response.body?.cancel();
    throw new Error("Image download failed or content is unsupported.");
  }

  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.length;
    if (bytes > MAX_IMAGE_BYTES) throw new Error("Image exceeds the maximum allowed size.");
    chunks.push(chunk);
  }
  const buffer = Buffer.concat(chunks, bytes);
  if (!await validImage(buffer, mimeType)) throw new Error("Invalid downloaded image.");

  return { buffer, mimeType };
}

async function indexItemImage(item, checkLease) {
  if (!item || typeof item.imageUrl !== "string" || !item.imageUrl.trim()) {
    throw new Error("Item image URL is required for image indexing.");
  }

  const { buffer, mimeType } = await downloadImage(item.imageUrl);
  const embedding = await generateImageEmbedding(buffer, mimeType);

  if (!Array.isArray(embedding) || embedding.length !== EMBEDDING_DIMENSION) {
    throw new Error(`Item image embedding must contain exactly ${EMBEDDING_DIMENSION} values.`);
  }

  const collection = await getImageCollection(vectorDeadline());
  const itemId = item._id.toString();

  await checkLease?.();
  await collection.upsert({
    ids: [itemId],
    embeddings: [embedding],
    metadatas: [vectorMetadata(item, "image")],
  });

  return { itemId, collection: collection.name || process.env.CHROMA_IMAGE_COLLECTION || "lost_found_image_embeddings" };
}

module.exports = {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_IMAGE_BYTES,
  downloadImage,
  indexItemImage,
  validateImageUrl,
};
