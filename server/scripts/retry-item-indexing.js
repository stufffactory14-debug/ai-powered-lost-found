require("dotenv").config();

const mongoose = require("mongoose");
const Item = require("../src/models/Item");
const { retryItemIndexing, getMaxRetries } = require("../src/services/itemIndexingService");

async function retryFailedItemIndexing() {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is missing.");

  await mongoose.connect(process.env.MONGODB_URI);
  const counts = { success: 0, skipped: 0, failed: 0 };

  try {
    const maxRetries = getMaxRetries();
    const items = await Item.find({
      $or: [
        { textIndexStatus: { $in: ["PENDING", "FAILED"] } },
        { imageIndexStatus: { $in: ["PENDING", "FAILED"] } },
        { textIndexStatus: { $exists: false } },
        { imageIndexStatus: { $exists: false }, imageUrl: { $exists: true, $ne: "" } },
      ],
    }).sort({ createdAt: 1 });

    for (const item of items) {
      const before = {
        text: item.textIndexStatus,
        image: item.imageIndexStatus,
        textAttempts: Number(item.textIndexAttempts) || 0,
        imageAttempts: Number(item.imageIndexAttempts) || 0,
      };

      const result = await retryItemIndexing(item);
      const attempted = !result.text.skipped || !result.image.skipped;
      const failed = result.text.status === "FAILED" || result.image.status === "FAILED";
      const exhausted = result.text.status === "FAILED" && (Number(item.textIndexAttempts) || 0) >= maxRetries
        || result.image.status === "FAILED" && (Number(item.imageIndexAttempts) || 0) >= maxRetries;

      if (!attempted && !failed) {
        counts.skipped += 1;
      } else if (failed || exhausted) {
        counts.failed += 1;
      } else {
        counts.success += 1;
      }

      console.log(`Item indexing retry ${item._id}: text=${result.text.status}, image=${result.image.status}, attempts=${before.textAttempts}/${before.imageAttempts}.`);
    }

    return counts;
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
}

if (require.main === module) {
  retryFailedItemIndexing()
    .then(({ success, skipped, failed }) => {
      console.log(`Item indexing retry complete: success=${success}, skipped=${skipped}, failed=${failed}.`);
    })
    .catch((error) => {
      console.error(`Item indexing retry could not complete: ${error.name || "Error"}`);
      process.exitCode = 1;
    });
}

module.exports = { retryFailedItemIndexing };
