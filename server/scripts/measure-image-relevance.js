require("dotenv").config({ quiet: true });
const mongoose = require("mongoose");
const Item = require("../src/models/Item");
const { getChromaClient, getImageCollectionName } = require("../src/config/chroma");

async function run() {
  await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false, serverSelectionTimeoutMS:10000 });
  const items = await Item.find({ status: "ACTIVE", imageUrl: { $exists: true } })
    .select("_id title category").sort({ createdAt: -1 }).limit(50).lean();
  const collection = await getChromaClient().getCollection({ name: getImageCollectionName(), embeddingFunction: null });
  console.log("Metric", collection.configuration?.hnsw?.space || collection.metadata?.["hnsw:space"] || "default L2");
  const stored = await collection.get({ ids: items.map((item) => String(item._id)), include: ["embeddings"] });
  for (const word of ["wallet", "phone"]) {
    const source = items.find((item) => item.title.toLowerCase().includes(word) && stored.ids.includes(String(item._id)));
    if (!source) { console.log(word, "no indexed source"); continue; }
    const vector = stored.embeddings[stored.ids.indexOf(String(source._id))];
    const result = await collection.query({ queryEmbeddings: [vector], nResults: Math.min(10, await collection.count()), include: ["distances"] });
    console.log("Query source", word);
    result.ids[0].forEach((id, index) => {
      const item = items.find((candidate) => String(candidate._id) === id);
      // Print category and distance only, never item content or vector values.
      console.log(item?.title.toLowerCase().includes("wallet") ? "wallet" : item?.title.toLowerCase().includes("phone") ? "phone" : "other", item?.category || "unknown", result.distances[0][index]);
    });
  }
}

run().catch((error) => { console.error("Measurement failed", error.name); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
