const Item = require("../models/Item");
const { indexItemText } = require("./itemEmbeddingService");
const { indexItemImage } = require("./itemImageEmbeddingService");

const DEFAULT_MAX_RETRIES = 3;
const MAX_ALLOWED_RETRIES = 10;

function getMaxRetries() {
  const configured = Number.parseInt(process.env.ITEM_INDEX_MAX_RETRIES, 10);
  return Number.isInteger(configured) && configured > 0
    ? Math.min(configured, MAX_ALLOWED_RETRIES)
    : DEFAULT_MAX_RETRIES;
}

function isSuccessful(status) {
  return status === "SUCCEEDED";
}

function isEligible(status, attempts, force) {
  if (force) return true;
  if (isSuccessful(status)) return false;
  return (Number(attempts) || 0) < getMaxRetries();
}

function failureCode(error, operation) {
  const name = error && typeof error.name === "string" ? error.name : "Error";
  if (name === "ValidationError") return `${operation}_VALIDATION_FAILED`;
  if (name === "AbortError" || name === "TimeoutError") return `${operation}_TIMEOUT`;
  return `${operation}_UNAVAILABLE`;
}

async function persistItem(item, update) {
  Object.assign(item, update);

  if (typeof item.save === "function") {
    await item.save();
    return;
  }

  if (item._id && typeof Item.updateOne === "function") {
    await Item.updateOne({ _id: item._id }, { $set: update });
  }
}

async function runTextIndex(item, { force = false } = {}) {
  if (!isEligible(item.textIndexStatus, item.textIndexAttempts, force)) {
    return { status: item.textIndexStatus || "PENDING", skipped: true };
  }

  const attempts = (Number(item.textIndexAttempts) || 0) + 1;
  await persistItem(item, {
    textIndexStatus: "PENDING",
    textIndexAttempts: attempts,
    textIndexLastAttemptAt: new Date(),
    textIndexLastErrorCode: undefined,
  });

  try {
    await indexItemText(item);
    await persistItem(item, {
      textIndexStatus: "SUCCEEDED",
      textIndexedAt: new Date(),
      textIndexLastErrorCode: undefined,
    });
    return { status: "SUCCEEDED", attempts };
  } catch (error) {
    const code = failureCode(error, "TEXT_INDEX");
    await persistItem(item, {
      textIndexStatus: "FAILED",
      textIndexLastErrorCode: code,
    });
    console.error("Item text indexing failed:", code);
    return { status: "FAILED", attempts, errorCode: code };
  }
}

async function runImageIndex(item, { force = false } = {}) {
  if (!item.imageUrl) {
    if (item.imageIndexStatus !== "NOT_APPLICABLE") {
      await persistItem(item, {
        imageIndexStatus: "NOT_APPLICABLE",
        imageIndexLastErrorCode: undefined,
      });
    }
    return { status: "NOT_APPLICABLE", skipped: true };
  }

  if (!isEligible(item.imageIndexStatus, item.imageIndexAttempts, force)) {
    return { status: item.imageIndexStatus || "PENDING", skipped: true };
  }

  const attempts = (Number(item.imageIndexAttempts) || 0) + 1;
  await persistItem(item, {
    imageIndexStatus: "PENDING",
    imageIndexAttempts: attempts,
    imageIndexLastAttemptAt: new Date(),
    imageIndexLastErrorCode: undefined,
  });

  try {
    await indexItemImage(item);
    await persistItem(item, {
      imageIndexStatus: "SUCCEEDED",
      imageIndexedAt: new Date(),
      imageIndexLastErrorCode: undefined,
    });
    return { status: "SUCCEEDED", attempts };
  } catch (error) {
    const code = failureCode(error, "IMAGE_INDEX");
    await persistItem(item, {
      imageIndexStatus: "FAILED",
      imageIndexLastErrorCode: code,
    });
    console.error("Item image indexing failed:", code);
    return { status: "FAILED", attempts, errorCode: code };
  }
}

async function indexItem(item, options = {}) {
  const text = await runTextIndex(item, options);
  const image = await runImageIndex(item, options);
  return { text, image };
}

async function retryItemIndexing(item) {
  return indexItem(item);
}

const indexExistingItem = retryItemIndexing;

module.exports = {
  DEFAULT_MAX_RETRIES,
  MAX_ALLOWED_RETRIES,
  getMaxRetries,
  indexItem,
  indexExistingItem,
  retryItemIndexing,
  runTextIndex,
  runImageIndex,
};
