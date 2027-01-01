const {
  EMBEDDING_DIMENSION,
  generateEmbedding,
} = require("../config/gemini");
const { getTextCollection, getExistingTextCollection } = require("../config/vectorStore");
const { vectorMetadata } = require("./itemLocationService");
const { vectorDeadline } = require("./providerDeadline");

const { eligibleText } = require("../config/aiPolicy");

function buildItemText({ title, description }) {
  return `Title: ${title}\nDescription: ${description}`.trim();
}

async function hasCurrentTextVector(itemId, revision) {
  const collection = await getExistingTextCollection(vectorDeadline());
  const result = await collection.get({ ids: [itemId], include: ["embeddings", "metadatas"] });
  if (!Array.isArray(result.ids)) throw new Error("Invalid text lookup.");
  if (!result.ids.length) return false;
  const vector = result.embeddings[0];
  if (result.ids[0] !== itemId || vector?.length !== EMBEDDING_DIMENSION || !vector.every(Number.isFinite)
    || (result.metadatas[0]?.revision ?? null) !== (revision ?? null)) {
    throw new Error("Existing text vector requires review.");
  }
  return true;
}

async function indexItemText(item, checkLease, missingOnly = false) {
  if (!eligibleText(item.title, item.description)) throw new Error("Report is ineligible for AI processing.");
  const document = buildItemText(item);
  const itemId = item._id.toString();
  if (missingOnly) {
    // Recheck under the lease before spending Gemini quota.
    if (await hasCurrentTextVector(itemId, item.textIndexRevision)) return;
    await checkLease();
  }
  const embedding = await generateEmbedding(document);

  if (!Array.isArray(embedding) || embedding.length !== EMBEDDING_DIMENSION) {
    throw new Error(`Item embedding must contain exactly ${EMBEDDING_DIMENSION} values.`);
  }

  const collection = await (missingOnly ? getExistingTextCollection : getTextCollection)(vectorDeadline());

  await checkLease?.();
  const record = {
    ids: [itemId],
    embeddings: [embedding],
    documents: [document],
    metadatas: [vectorMetadata(item, "text")],
  };
  // Collection add is insert-only. Normal report edits still require upsert.
  if (missingOnly) {
    await collection.add(record);
    if (!await hasCurrentTextVector(itemId, item.textIndexRevision)) throw new Error("Unconfirmed insertion.");
  } else {
    await collection.upsert(record);
  }

  return { itemId, collection: collection.name || process.env.CHROMA_TEXT_COLLECTION };
}

module.exports = { buildItemText, indexItemText };
