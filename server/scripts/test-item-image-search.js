// This suite exercises Chroma through mocked collections.
process.env.VECTOR_STORE_PROVIDER = "chroma";

const assert = require("node:assert/strict");

const controllerPath = require.resolve("../src/controllers/itemController");
const itemPath = require.resolve("../src/models/Item");
const cloudinaryPath = require.resolve("../src/config/cloudinary");
const textEmbeddingPath = require.resolve("../src/services/itemEmbeddingService");
const imageEmbeddingPath = require.resolve("../src/services/itemImageEmbeddingService");
const categorizationPath = require.resolve("../src/services/itemCategorizationService");
const geminiPath = require.resolve("../src/config/gemini");
const chromaPath = require.resolve("../src/config/chroma");

const embedding = Array.from({ length: 3072 }, () => 0.1);
let queryResult = { ids: [[]], distances: [[]] };
let activeItems = [];
let findFilter;
let shouldFailEmbedding = false;
let shouldFailChroma = false;
let lastQuery;
const ids = new Map();
function idFor(name) {
  if (!ids.has(name)) ids.set(name, (ids.size + 1).toString(16).padStart(24, "0"));
  return ids.get(name);
}

const Item = {
  schema: { path: () => ({ enumValues: ["LOST", "FOUND"] }) },
  find(filter) {
    findFilter = filter;
    return {
      populate: async () => activeItems.filter((item) => item.status === filter.status && filter._id.$in.includes(item._id)),
    };
  },
};

require.cache[itemPath] = { id: itemPath, filename: itemPath, loaded: true, exports: Item };
require.cache[cloudinaryPath] = {
  id: cloudinaryPath,
  filename: cloudinaryPath,
  loaded: true,
  exports: { cloudinary: {}, isCloudinaryConfigured: () => false },
};
require.cache[textEmbeddingPath] = {
  id: textEmbeddingPath,
  filename: textEmbeddingPath,
  loaded: true,
  exports: { indexItemText: async () => {} },
};
require.cache[imageEmbeddingPath] = {
  id: imageEmbeddingPath,
  filename: imageEmbeddingPath,
  loaded: true,
  exports: { ALLOWED_IMAGE_MIME_TYPES: ["image/jpeg", "image/png"], indexItemImage: async () => {} },
};
require.cache[categorizationPath] = {
  id: categorizationPath,
  filename: categorizationPath,
  loaded: true,
  exports: { ALLOWED_CATEGORIES: ["Electronics"], categorizeItem: async () => ({ category: "Electronics" }) },
};
require.cache[geminiPath] = {
  id: geminiPath,
  filename: geminiPath,
  loaded: true,
  exports: {
    EMBEDDING_DIMENSION: 3072,
    generateEmbedding: async () => embedding,
    generateImageEmbedding: async () => {
      if (shouldFailEmbedding) throw new Error("temporary Gemini failure");
      return embedding;
    },
  },
};
require.cache[chromaPath] = {
  id: chromaPath,
  filename: chromaPath,
  loaded: true,
  exports: {
    getExistingTextCollection: async () => ({}),
    getExistingImageCollection: async () => {
      if (shouldFailChroma) throw new Error("Chroma unavailable");
      return { query: async (options) => {
        lastQuery = options;
        const names = queryResult.ids[0].slice(0, options.nResults);
        return {
          ids: [names.map((name) => name === "invalid-id" ? name : idFor(name))],
          distances: [queryResult.distances[0].slice(0, options.nResults)],
          metadatas: queryResult.metadatas,
        };
      } };
    },
  },
};

const { searchItemsByImage } = require(controllerPath);

function responseFor() {
  const response = { statusCode: 200, body: null };
  return {
    response,
    res: {
      status(code) { response.statusCode = code; return this; },
      json(body) { response.body = body; return this; },
    },
  };
}

function item(name, userId = "other-user") {
  return {
    _id: idFor(name),
    userId,
    title: name,
    status: "ACTIVE",
  };
}

async function runSearch({ file = { mimetype: "image/png", buffer: Buffer.from("png") }, query = {}, userId = "requester" } = {}) {
  const { response, res } = responseFor();
  await searchItemsByImage({ file, query, userId }, res);
  return response;
}

(async () => {
  const originalThreshold = process.env.IMAGE_SEARCH_MAX_DISTANCE;
  delete process.env.IMAGE_SEARCH_MAX_DISTANCE;

  let response = await runSearch({ file: null });
  assert.equal(response.statusCode, 400);

  response = await runSearch({ file: { mimetype: "image/gif", buffer: Buffer.from("gif") } });
  assert.equal(response.statusCode, 400);

  queryResult = { ids: [["own", "near", "far"]], distances: [[0.1, 0.2, 0.9]] };
  activeItems = [item("own", "requester"), item("near"), item("far")];
  response = await runSearch({ query: { limit: "3" } });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body.items.map(({ _id }) => _id), [idFor("near")]);
  assert.deepEqual(findFilter, { _id: { $in: ["own", "near"].map(idFor) }, status: "ACTIVE" });
  assert.equal(response.body.items[0].distance, 0.2);
  assert.equal(response.body.items[0].email, undefined);
  activeItems.find((item) => item._id === idFor("near")).status = "HANDOVER_PENDING";
  response = await runSearch({ query: { limit: "3" } });
  assert.deepEqual(response.body.items, []);

  queryResult = {
    ids: [["black-samsung-phone", "black-smartphone", "black-wallet"]],
    distances: [[0.18, 0.31, 0.82]],
  };
  activeItems = [
    item("black-samsung-phone"),
    item("black-smartphone"),
    item("black-wallet"),
  ];
  response = await runSearch({ query: { limit: "3" } });
  assert.deepEqual(
    response.body.items.map(({ _id }) => _id),
    ["black-samsung-phone", "black-smartphone"].map(idFor),
    "phone matches inside the threshold should rank ahead of the wallet outside it",
  );

  queryResult = {
    ids: [["phone", "smartphone", "wallet", "wallet-title"]],
    distances: [[0.0, 0.0, 0.68091494, 0.68091494]],
  };
  activeItems = [item("phone"), item("smartphone"), item("wallet"), item("wallet-title")];
  response = await runSearch({ query: { limit: "4" } });
  assert.deepEqual(
    response.body.items.map(({ _id }) => _id),
    ["phone", "smartphone", "wallet", "wallet-title"].map(idFor),
    "the observed distances should remain included with the default 0.75 threshold",
  );

  process.env.IMAGE_SEARCH_MAX_DISTANCE = "0.1";
  response = await runSearch({ query: { limit: "4" } });
  assert.deepEqual(
    response.body.items.map(({ _id }) => _id),
    ["phone", "smartphone"].map(idFor),
    "a local 0.1 threshold should retain exact matches and exclude 0.68091494",
  );
  if (originalThreshold === undefined) delete process.env.IMAGE_SEARCH_MAX_DISTANCE;
  else process.env.IMAGE_SEARCH_MAX_DISTANCE = originalThreshold;
  process.env.IMAGE_SEARCH_MAX_DISTANCE = "0.75";

  queryResult = { ids: [["second", "first"]], distances: [[0.2, 0.4]] };
  activeItems = [item("first"), item("second")];
  response = await runSearch({ query: { limit: "2" } });
  assert.deepEqual(response.body.items.map(({ _id }) => _id), ["second", "first"].map(idFor));

  // The first five slots are unavailable. An eligible match must still surface at limit 1.
  activeItems = [
    item("own", { _id: "requester" }), { ...item("closed"), status: "RESOLVED" },
    { ...item("pending"), status: "HANDOVER_PENDING" },
    { ...item("edited"), imageIndexRevision: "new", imageIndexStatus: "SUCCEEDED" },
    { ...item("failed"), imageIndexStatus: "FAILED" }, item("last"),
  ];
  queryResult = {
    ids: [["own", "closed", "pending", "edited", "failed", "edited", "last"]],
    distances: [[0, 0.01, 0.02, 0.03, 0.04, 0.05, 0.06]],
    metadatas: [[null, null, null, { revision: "old" }, null, { revision: "new" }, null]],
  };
  response = await runSearch({ query: { limit: "1" } });
  assert.equal(lastQuery.nResults, 6);
  assert.deepEqual(response.body.items.map(({ distance }) => distance), [0.05]);
  assert.equal(response.body.items[0]._id, idFor("edited"));
  assert.doesNotMatch(JSON.stringify(response.body), /imageIndex|verification|email|phone/);
  response = await runSearch({ query: { limit: "2" } });
  assert.deepEqual(response.body.items.map(({ distance }) => distance), [0.05, 0.06]);

  activeItems = [item("same"), item("other"), item("boundary"), item("beyond")];
  queryResult = {
    ids: [["invalid-id", "beyond", "boundary", "other", "same", "same"]],
    distances: [[0, 0.750001, 0.75, 0, 0, 0.1]],
  };
  response = await runSearch({ query: { limit: "5" } });
  assert.equal(lastQuery.nResults, 10);
  assert.deepEqual(response.body.items.map(({ _id }) => _id), ["same", "other", "boundary"].map(idFor));
  assert.deepEqual(response.body.items.map(({ distance }) => distance), [0, 0, 0.75]);
  response = await runSearch({ query: { limit: "1" } });
  assert.deepEqual(response.body.items.map(({ _id }) => _id), [idFor("same")]);

  queryResult = { ids: [["same"]], distances: [[NaN]] };
  response = await runSearch();
  assert.equal(response.statusCode, 503);
  assert.equal(response.body.items, undefined);

  queryResult = { ids: [["far"]], distances: [[0.9]] };
  activeItems = [item("far")];
  response = await runSearch();
  assert.deepEqual(response.body, { success: true, items: [] });

  shouldFailEmbedding = true;
  response = await runSearch();
  assert.equal(response.statusCode, 503);
  assert.equal(response.body.items, undefined);
  assert.equal(response.body.message, "Image search is temporarily unavailable.");
  shouldFailEmbedding = false;
  shouldFailChroma = true;
  response = await runSearch();
  assert.equal(response.statusCode, 503);
  assert.equal(response.body.items, undefined);
  shouldFailChroma = false;

  response = await runSearch({ query: { limit: "0" } });
  assert.equal(response.statusCode, 400);

  if (originalThreshold === undefined) delete process.env.IMAGE_SEARCH_MAX_DISTANCE;
  else process.env.IMAGE_SEARCH_MAX_DISTANCE = originalThreshold;

  console.log("Image search validation, threshold filtering, ranking, owner exclusion, empty result, and failure checks passed.");
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
