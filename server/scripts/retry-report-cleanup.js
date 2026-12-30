require("dotenv").config({ quiet: true });
const mongoose = require("mongoose");
const connectDatabase = require("../src/config/db");
const ReportCleanup = require("../src/models/ReportCleanup");
const { processCleanup } = require("../src/services/reportCleanupService");

async function retryCleanup() {
  await connectDatabase();
  const tasks = await ReportCleanup.find().sort({ updatedAt: 1, _id: 1 }).limit(50).lean();
  let completed = 0;
  for (const task of tasks) {
    if (await processCleanup(task)) completed++;
  }
  console.log(`External cleanup: completed=${completed}, remaining=${await ReportCleanup.countDocuments()}.`);
  if (tasks.length !== completed) process.exitCode = 1;
}

retryCleanup().finally(() => mongoose.disconnect()).catch(() => {
  console.error("External cleanup could not complete.");
  process.exitCode = 1;
});
