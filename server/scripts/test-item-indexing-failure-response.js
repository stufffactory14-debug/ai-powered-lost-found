const assert = require("node:assert/strict");

const controllerPath = require.resolve("../src/controllers/itemController");
const itemPath = require.resolve("../src/models/Item");
const cloudinaryPath = require.resolve("../src/config/cloudinary");
const imagePath = require.resolve("../src/services/itemImageEmbeddingService");
const categorizationPath = require.resolve("../src/services/itemCategorizationService");
const indexingPath = require.resolve("../src/services/itemIndexingService");

const createdItem = {
  _id: "item-after-index-failure",
  toObject() { return { ...this }; },
};
let createCalls = 0;

require.cache[itemPath] = {
  id: itemPath,
  filename: itemPath,
  loaded: true,
  exports: {
    schema: { path: () => ({ enumValues: ["LOST", "FOUND"] }) },
    create: async (data) => {
      createCalls += 1;
      Object.assign(createdItem, data);
      return createdItem;
    },
  },
};
require.cache[cloudinaryPath] = {
  id: cloudinaryPath,
  filename: cloudinaryPath,
  loaded: true,
  exports: { cloudinary: {}, isCloudinaryConfigured: () => false },
};
require.cache[imagePath] = {
  id: imagePath,
  filename: imagePath,
  loaded: true,
  exports: { ALLOWED_IMAGE_MIME_TYPES: ["image/jpeg", "image/png"] },
};
require.cache[categorizationPath] = {
  id: categorizationPath,
  filename: categorizationPath,
  loaded: true,
  exports: {
    ALLOWED_CATEGORIES: ["Bags"],
    categorizeItem: async () => ({ category: "Bags" }),
  },
};
require.cache[indexingPath] = {
  id: indexingPath,
  filename: indexingPath,
  loaded: true,
  exports: {
    indexItem: async () => { throw new Error("Chroma unavailable"); },
  },
};

delete require.cache[controllerPath];
const { createItem } = require(controllerPath);

(async () => {
  const response = { statusCode: 200, body: null };
  const res = {
    status(code) { response.statusCode = code; return this; },
    json(body) { response.body = body; return this; },
  };

  await createItem({
    body: {
      title: "Blue bag",
      description: "A blue bag near the library.",
      category: "Bags",
      type: "FOUND",
      location: "Library",
    },
    userId: "owner-1",
  }, res);

  assert.equal(createCalls, 1);
  assert.equal(response.statusCode, 201);
  assert.equal(response.body.success, true);
  assert.equal(response.body.itemId, undefined);
  assert.equal(response.body.indexing.text.status, "FAILED");
  assert.equal(response.body.message, "Item created successfully, but indexing requires recovery.");
  console.log("Post-save indexing failure preserves the saved item and returns a non-duplicate 201 response.");
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
