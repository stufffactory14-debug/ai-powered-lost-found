require("dotenv").config();

const crypto = require("node:crypto");
const mongoose = require("mongoose");
const Item = require("../src/models/Item");
const { downloadImage } = require("../src/services/itemImageEmbeddingService");
const { getImageCollection, getImageCollectionName } = require("../src/config/chroma");

const ITEM_IDS = [
  "6ac28bb7c1b71cfa89d9a7bd",
  "6ac28d9702e93ca9b8fb25c4",
  "6ad1d30fe0a9b5152c85b6c0",
  "6ad1e5102fd7f22e6446aac5",
];

function hash(value) {
  return crypto.createHash("sha256").update(value).digest("hex").slice(0, 16);
}

function vectorHash(vector) {
  return hash(Buffer.from(JSON.stringify(vector)));
}

function maxDifference(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return null;
  return left.reduce((maximum, value, index) => Math.max(maximum, Math.abs(value - right[index])), 0);
}

async function run() {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is missing.");
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });

  try {
    const items = await Item.find({ _id: { $in: ITEM_IDS } })
      .select("_id title status imageUrl")
      .lean();
    const itemsById = new Map(items.map((item) => [item._id.toString(), item]));
    const downloaded = new Map();

    for (const id of ITEM_IDS) {
      const item = itemsById.get(id);
      if (!item) {
        console.log(`Mongo item missing: id=${id}`);
        continue;
      }
      const parsedUrl = new URL(item.imageUrl);
      const image = await downloadImage(item.imageUrl);
      const bytes = Buffer.from(image.buffer);
      downloaded.set(id, bytes);
      console.log(`Mongo item: id=${id} status=${item.status} title=${item.title} urlHash=${hash(item.imageUrl)} pathHash=${hash(parsedUrl.pathname)} imageHash=${hash(bytes)}`);
    }

    const collection = await getImageCollection();
    const stored = await collection.get({ ids: ITEM_IDS, include: ["embeddings", "metadatas"] });
    const indexById = new Map((stored.ids || []).map((id, index) => [id.toString(), index]));

    for (const id of ITEM_IDS) {
      const index = indexById.get(id);
      const vector = index === undefined ? null : stored.embeddings?.[index];
      console.log(`Chroma vector: id=${id} present=${Boolean(vector)} dimension=${vector?.length || 0} vectorHash=${vector ? vectorHash(vector) : "none"}`);
    }

    const walletA = stored.embeddings?.[indexById.get(ITEM_IDS[0])];
    const walletB = stored.embeddings?.[indexById.get(ITEM_IDS[1])];
    const phoneA = stored.embeddings?.[indexById.get(ITEM_IDS[2])];
    const phoneB = stored.embeddings?.[indexById.get(ITEM_IDS[3])];
    console.log(`Wallet vectors identical=${Boolean(walletA && walletB && maxDifference(walletA, walletB) === 0)}`);
    console.log(`Phone vectors identical=${Boolean(phoneA && phoneB && maxDifference(phoneA, phoneB) === 0)}`);
    console.log(`Wallet-to-phone maxDifference=${maxDifference(walletA, phoneA)}`);
    console.log(`Source image is wallet-A=${downloaded.has(ITEM_IDS[0])}, source title=${itemsById.get(ITEM_IDS[0])?.title || "missing"}`);
    console.log(`Image collection=${getImageCollectionName()}`);
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
}

run().catch((error) => {
  console.error(`Image vector integrity diagnostic failed: ${error.name || "Error"}`);
  process.exitCode = 1;
});
