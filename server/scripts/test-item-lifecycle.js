// This suite exercises Chroma through mocked collections.
process.env.VECTOR_STORE_PROVIDER = "chroma";

const assert = require("node:assert/strict");

const mongoosePath = require.resolve("mongoose");
const itemPath = require.resolve("../src/models/Item");
const claimPath = require.resolve("../src/models/Claim");
const chromaPath = require.resolve("../src/config/chroma");
const controllerPath = require.resolve("../src/controllers/itemController");
let item = { _id: "item-1", userId: "owner-1", status: "ACTIVE", type: "FOUND", title: "Phone" };
let claimCount = 0;
let deletedIds = [];
let concurrentEdit = false;

const cleanupPath = require.resolve("../src/models/ReportCleanup");
const pending = new Map();
let failText = true;
let failMongo = false;
const session = {};
require.cache[mongoosePath] = { id: mongoosePath, filename: mongoosePath, loaded: true, exports: {
  isValidObjectId: (id) => /^item-/.test(id),
  connection: { transaction: (work) => work(session) },
} };
require.cache[cleanupPath] = { id: cleanupPath, filename: cleanupPath, loaded: true, exports: {
  create: async (tasks, options) => {
    assert.equal(options.session, session);
    return tasks.map((task) => {
      task._id = task.kind;
      pending.set(task._id, task);
      return task;
    });
  },
  deleteOne: async ({ _id }) => pending.delete(_id),
  updateOne: async () => {},
} };
require.cache[itemPath] = { id: itemPath, filename: itemPath, loaded: true, exports: {
  schema: { path: () => ({ enumValues: ["LOST", "FOUND"] }) },
  find: () => ({ sort: () => [] }),
  findById: () => ({ populate: async () => item }),
  findOne: async (filter) => filter.userId === item.userId && filter._id === item._id ? item : null,
  findOneAndUpdate: async (filter, update) => (filter.userId === item.userId && filter._id === item._id && filter.status === item.status ? (item.status = update.$set.status, item) : null),
  exists: async ({ _id }) => !deletedIds.includes(_id),
  deleteOne: async (filter, options) => {
    assert.equal(options.session, session);
    if (failMongo) throw new Error("fixture");
    assert.equal(filter.userId, item.userId);
    assert.equal(filter.editRevision, item.editRevision ?? null);
    if (concurrentEdit) return { deletedCount: 0 };
    deletedIds.push(item._id);
    return { deletedCount: 1 };
  },
} };
require.cache[claimPath] = { id: claimPath, filename: claimPath, loaded: true, exports: {
  countDocuments: async () => claimCount,
  exists: async ({ claimedBy, status }) => claimedBy === "accepted-user" && status === "ACCEPTED",
} };
require.cache[chromaPath] = { id: chromaPath, filename: chromaPath, loaded: true, exports: {
  getExistingTextCollection: async () => {
    if (failText) throw new Error("Chroma unavailable");
    return { delete: async ({ ids }) => deletedIds.push(`text:${ids[0]}`) };
  },
  getExistingImageCollection: async () => ({ delete: async ({ ids }) => deletedIds.push(`image:${ids[0]}`) }),
  getImageCollectionName: () => "lost_found_image_embeddings",
} };
const { getMyItems, getItemById, resolveMyItem, deleteMyItem } = require(controllerPath);

function responseFor() { const response = { statusCode: 200, body: null }; return { response, res: { status(code) { response.statusCode = code; return this; }, json(body) { response.body = body; return this; } } }; }

(async () => {
  let result = responseFor(); await getMyItems({ userId: "owner-1", query: {} }, result.res); assert.equal(result.response.statusCode, 200); assert.deepEqual(result.response.body.items, []);
  const body = { status: "RESOLVED" };
  result = responseFor(); await resolveMyItem({ params: { id: "item-1" }, userId: "other", body }, result.res); assert.equal(result.response.statusCode, 404);
  item.status = "ACTIVE"; result = responseFor(); await resolveMyItem({ params: { id: "item-1" }, userId: "owner-1", body }, result.res); assert.equal(result.response.statusCode, 200); assert.equal(item.status, "RESOLVED");
  item.status = "ACTIVE"; claimCount = 1; result = responseFor(); await deleteMyItem({ params: { id: "item-1" }, userId: "owner-1" }, result.res); assert.equal(result.response.statusCode, 409);
  claimCount = 0;
  concurrentEdit = true;
  result = responseFor();
  await deleteMyItem({ params: { id: "item-1" }, userId: "owner-1" }, result.res);
  assert.equal(result.response.statusCode, 409);
  assert.deepEqual(deletedIds, []);
  concurrentEdit = false;
  failMongo = true;
  result = responseFor();
  await deleteMyItem({ params: { id: "item-1" }, userId: "owner-1" }, result.res);
  assert.equal(result.response.statusCode, 500);
  assert.deepEqual(deletedIds, []);
  assert.equal(pending.size, 0);
  failMongo = false;
  result = responseFor();
  await deleteMyItem({ params: { id: "item-1" }, userId: "owner-1" }, result.res);
  assert.equal(result.response.statusCode, 200);
  assert.deepEqual(deletedIds, ["item-1", "image:item-1"]);
  assert.deepEqual([...pending.keys()], ["text"]);
  failText = false;
  const { processCleanup } = require("../src/services/reportCleanupService");
  assert.equal(await processCleanup(pending.get("text")), true);
  assert.equal(pending.size, 0);
  assert.deepEqual(deletedIds, ["item-1", "image:item-1", "text:item-1"]);
  item.status = "HANDOVER_PENDING";
  const params = { id: "item-1" };
  result = responseFor();
  await resolveMyItem({ params, userId: "owner-1", body }, result.res);
  assert.equal(result.response.statusCode, 404);
  result = responseFor();
  await deleteMyItem({ params, userId: "owner-1" }, result.res);
  assert.equal(result.response.statusCode, 409);
  for (const [userId, expected] of [[undefined, 404], ["unrelated", 404], ["owner-1", 200], ["accepted-user", 200]]) {
    result = responseFor();
    await getItemById({ params, userId }, result.res);
    assert.equal(result.response.statusCode, expected);
  }
  console.log("Item lifecycle ownership, resolution, claim protection, and index cleanup checks passed.");
})().catch((error) => { console.error(error.message); process.exitCode = 1; });
