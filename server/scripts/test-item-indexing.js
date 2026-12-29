const assert = require("node:assert/strict");

process.env.ITEM_INDEX_MAX_RETRIES = "2";

const servicePath = require.resolve("../src/services/itemIndexingService");
const itemPath = require.resolve("../src/models/Item");
const textPath = require.resolve("../src/services/itemEmbeddingService");
const imagePath = require.resolve("../src/services/itemImageEmbeddingService");

let textCalls = 0;
let imageCalls = 0;
let failText = false;
let failImage = false;

require.cache[itemPath] = {
  id: itemPath,
  filename: itemPath,
  loaded: true,
  exports: { updateOne: async () => ({ matchedCount: 1 }) },
};
require.cache[textPath] = {
  id: textPath,
  filename: textPath,
  loaded: true,
  exports: {
    indexItemText: async () => {
      textCalls += 1;
      if (failText) throw new Error("simulated text failure");
    },
  },
};
require.cache[imagePath] = {
  id: imagePath,
  filename: imagePath,
  loaded: true,
  exports: {
    indexItemImage: async () => {
      imageCalls += 1;
      if (failImage) throw new Error("simulated image failure");
    },
  },
};

delete require.cache[servicePath];
const { indexItem } = require(servicePath);

function itemWithImage() {
  const item = {
    _id: "item-1",
    imageUrl: "https://res.cloudinary.com/demo/sample.png",
    textIndexStatus: "PENDING",
    imageIndexStatus: "PENDING",
    textIndexAttempts: 0,
    imageIndexAttempts: 0,
    async save() {},
  };
  return item;
}

(async () => {
  const successful = itemWithImage();
  let result = await indexItem(successful);
  assert.equal(result.text.status, "SUCCEEDED");
  assert.equal(result.image.status, "SUCCEEDED");
  assert.equal(successful.textIndexAttempts, 1);
  assert.equal(successful.imageIndexAttempts, 1);
  const textCallsAfterSuccess = textCalls;
  const imageCallsAfterSuccess = imageCalls;
  result = await indexItem(successful);
  assert.equal(result.text.skipped, true);
  assert.equal(result.image.skipped, true);
  assert.equal(textCalls, textCallsAfterSuccess);
  assert.equal(imageCalls, imageCallsAfterSuccess);

  failText = true;
  failImage = true;
  const failed = itemWithImage();
  result = await indexItem(failed);
  assert.equal(result.text.status, "FAILED");
  assert.equal(result.image.status, "FAILED");
  assert.equal(failed.textIndexAttempts, 1);
  assert.equal(failed.imageIndexAttempts, 1);
  result = await indexItem(failed);
  assert.equal(result.text.status, "FAILED");
  assert.equal(result.image.status, "FAILED");
  assert.equal(failed.textIndexAttempts, 2);
  assert.equal(failed.imageIndexAttempts, 2);
  result = await indexItem(failed);
  assert.equal(result.text.skipped, true);
  assert.equal(result.image.skipped, true);
  assert.equal(failed.textIndexAttempts, 2);
  assert.equal(failed.imageIndexAttempts, 2);

  const withoutImage = { _id: "item-2", imageUrl: "", textIndexStatus: "SUCCEEDED", imageIndexStatus: "PENDING", imageIndexAttempts: 0, async save() {} };
  result = await indexItem(withoutImage);
  assert.equal(result.image.status, "NOT_APPLICABLE");

  console.log("Item indexing success, failure, bounded retry, idempotency, and no-image checks passed.");
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
