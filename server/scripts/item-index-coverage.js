const mongoose = require("mongoose");
if (require.main === module) {
  require("dotenv").config({ quiet: true });
  // Even opening the diagnostic connection must not create collections or indexes.
  mongoose.set("autoCreate", false);
  mongoose.set("autoIndex", false);
}
const connectDatabase = require("../src/config/db");
const { diagnoseCoverage, reconcileText, DEFAULT_BATCH_SIZE, MAX_BATCH_SIZE } = require("../src/services/indexCoverageService");

function parseOptions(args) {
  const options = { execute: false, batchSize: DEFAULT_BATCH_SIZE, includeSucceeded: false };
  const seen = new Set();
  for (const arg of args) {
    const [key, value] = arg.split("=");
    if (seen.has(key)) throw new Error("Duplicate argument.");
    seen.add(key);
    if (arg === "--execute") options.execute = true;
    else if (arg === "--include-succeeded") options.includeSucceeded = true;
    else if (/^--batch-size=[1-9]\d*$/.test(arg) && Number(value) <= MAX_BATCH_SIZE) {
      options.batchSize = Number(value);
    } else throw new Error("Invalid argument.");
  }
  return options;
}

async function main([command, ...args]) {
  let options;
  try {
    if (command === "reconcile") options = parseOptions(args);
    else if (command !== "diagnose" || args.length) throw new Error("Invalid command.");
  } catch {
    console.error(`Use diagnose or reconcile [--batch-size=1..${MAX_BATCH_SIZE}] [--include-succeeded] [--execute].`);
    process.exitCode = 1;
    return;
  }
  if (options?.execute && !process.env.GEMINI_API_KEY?.trim()) {
    throw new Error("Gemini unavailable.");
  }
  await connectDatabase();
  const report = options ? await reconcileText(options) : await diagnoseCoverage();
  console.log(JSON.stringify(report, null, 2));
  if (report.failed) process.exitCode = 1;
}

if (require.main === module) {
  main(process.argv.slice(2)).finally(() => mongoose.disconnect()).catch(() => {
    console.error("Index check stopped. Check MongoDB, existing Chroma collections and provider configuration. Rerun the diagnostic before retrying.");
    process.exitCode = 1;
  });
}

module.exports = { parseOptions };
