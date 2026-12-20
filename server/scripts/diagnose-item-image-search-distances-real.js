require("dotenv").config();

const mongoose = require("mongoose");
const Item = require("../src/models/Item");
const { downloadImage } = require("../src/services/itemImageEmbeddingService");
const { generateImageEmbedding, EMBEDDING_DIMENSION } = require("../src/config/gemini");
const { getImageCollection, getImageCollectionName } = require("../src/config/chroma");

async function run() {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is missing.");
  if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is missing.");

  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  try {
    const filter = process.env.IMAGE_SEARCH_DIAGNOSTIC_ITEM_ID
      ? { _id: process.env.IMAGE_SEARCH_DIAGNOSTIC_ITEM_ID, imageUrl: { $exists: true, $ne: "" } }
      : { status: "ACTIVE", imageUrl: { $exists: true, $type: "string", $ne: "" } };
    const sourceItem = await Item.findOne(filter).select("_id imageUrl").lean();
    if (!sourceItem) throw new Error("No image-backed diagnostic item was found.");

    const { buffer, mimeType } = await downloadImage(sourceItem.imageUrl);
    const embedding = await generateImageEmbedding(buffer, mimeType);
    if (embedding.length !== EMBEDDING_DIMENSION) throw new Error("Diagnostic embedding dimension is invalid.");

    const collection = await getImageCollection();
    const result = await collection.query({
      queryEmbeddings: [embedding],
      nResults: 10,
      include: ["distances"],
    });
    const ids = result.ids?.[0] || [];
    const distances = result.distances?.[0] || [];
    const matches = await Item.find({ _id: { $in: ids } })
      .select("_id title category status")
      .lean();
    const byId = new Map(matches.map((item) => [item._id.toString(), item]));

    const metric = collection.metadata?.["hnsw:space"] || "default (Chroma L2)";
    console.log(`Image distance diagnostic: collection=${getImageCollectionName()}, metric=${metric}, source=${sourceItem._id}`);
    ids.forEach((id, index) => {
      const item = byId.get(id.toString());
      console.log(`id=${id} distance=${distances[index]} status=${item?.status || "not-found"} title=${item?.title || "not-found"}`);
    });
    console.log(`Configured maximum distance: ${process.env.IMAGE_SEARCH_MAX_DISTANCE || "0.75 (default)"}`);
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
}

run().catch((error) => {
  console.error(`Image distance diagnostic failed: ${error.name || "Error"}`);
  process.exitCode = 1;
});
