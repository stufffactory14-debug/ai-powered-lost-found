require("dotenv").config({ quiet: true });
const mongoose = require("mongoose");
const connectDatabase = require("../src/config/db");
const Item = require("../src/models/Item");
const { retryItemIndexing, getMaxRetries, noActiveIndexLease } = require("../src/services/itemIndexingService");

function eligible(kind) {
  return {
    [`${kind}IndexStatus`]: { $in: ["PENDING", "FAILED"] },
    $or: [{ [`${kind}IndexAttempts`]: null }, { [`${kind}IndexAttempts`]: { $lt: getMaxRetries() } }],
  };
}

async function retryFailedItemIndexing() {
  await connectDatabase();
  const counts = { success: 0, skipped: 0, failed: 0 };
  try {
    // Only retry recorded work. Do not re-embed untracked legacy reports.
    const items = await Item.find({
      $and: [noActiveIndexLease(), { $or: [
        { status: "ACTIVE", ...eligible("text") },
        { status: "ACTIVE", ...eligible("image") },
        { imageIndexOperation: "DELETE", ...eligible("image") },
      ] }],
    }).select("+textAIConfirmed +imageAIConfirmed").sort({ updatedAt: 1, _id: 1 }).limit(50).lean();

    for (const item of items) {
      try {
        const results = Object.values(await retryItemIndexing(item));
        if (results.some(({ status }) => status === "FAILED")) counts.failed++;
        else if (results.every(({ skipped }) => skipped)) counts.skipped++;
        else counts.success++;
      } catch {
        counts.failed++;
        console.warn("Could not persist an indexing attempt.");
      }
    }
    return counts;
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  retryFailedItemIndexing()
    .then(({ success, skipped, failed }) => {
      console.log(`Item indexing retry complete: success=${success}, skipped=${skipped}, failed=${failed}.`);
      if (failed) process.exitCode = 1;
    })
    .catch(() => {
      console.error("Item indexing retry could not complete.");
      process.exitCode = 1;
    });
}

module.exports = { retryFailedItemIndexing };
