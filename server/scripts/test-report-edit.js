// This suite exercises Chroma through mocked collections.
process.env.VECTOR_STORE_PROVIDER = "chroma";

const assert = require("node:assert/strict");
const { before, beforeEach, after, test } = require("node:test");
const { once } = require("node:events");
const { randomBytes } = require("node:crypto");
const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const Item = require("../src/models/Item");
const Claim = require("../src/models/Claim");
const User = require("../src/models/User");
const ReportCleanup = require("../src/models/ReportCleanup");
const pending = new Map();
mongoose.connection.transaction = async (work) => work({});
ReportCleanup.collection.insertOne = async (task) => {
  pending.set(String(task._id), task);
  return { insertedId: task._id };
};
ReportCleanup.collection.deleteOne = async ({ _id }) => ({ deletedCount: Number(pending.delete(String(_id))) });
ReportCleanup.collection.updateOne = async () => ({ matchedCount: 1 });

process.env.JWT_SECRET = randomBytes(32).toString("hex");
process.env.JWT_EXPIRES_IN = "5m";
process.env.RATE_LIMIT_ITEM_EDIT_MAX = "100";
const owner = new mongoose.Types.ObjectId();
const other = new mongoose.Types.ObjectId();
const id = new mongoose.Types.ObjectId();
const oldUrl = "https://res.cloudinary.com/demo/image/upload/v1/lost-and-found/old.png";
const newUrl = oldUrl.replace("old.png", "new.png");
const originalFetch = global.fetch;
let report, locked, failure, events, vectors, duringUpload, server;

// Keep the actual schema, casting, route, JWT, Multer and controllers. Only
// substitute the database driver and external providers in this test process.
function matches(row, filter) {
  return Object.entries(filter).every(([key, value]) => {
    if (key === "$or") return value.some((clause) => matches(row, clause));
    if (value?.$in) return value.$in.some((entry) => matches(row, { [key]: entry }));
    if (value?.$lte) return row[key] <= value.$lte;
    if (value == null) return row[key] == null;
    if (value instanceof Date) return +row[key] === +value;
    return String(row[key]) === String(value);
  });
}

function read(filter, options) {
  if (!matches(report, filter)) return null;
  const fields = options?.projection || {};
  const inclusive = Object.values(fields).includes(1);
  return Object.fromEntries(Object.entries(report).filter(([key]) =>
    key === "_id" || (inclusive ? fields[key] === 1 : fields[key] !== 0)));
}

function write(filter, update) {
  if (!matches(report, filter)) return false;
  Object.assign(report, update.$set);
  for (const key of Object.keys(update.$unset || {})) delete report[key];
  for (const [key, n] of Object.entries(update.$inc || {})) report[key] = (report[key] || 0) + n;
  return true;
}

Item.collection.findOne = async (filter, options) => read(filter, options);
Item.collection.find = (filter, options) => ({ toArray: async () => [read(filter, options)].filter(Boolean) });
User.collection.find = () => ({ toArray: async () => [{ _id: owner, name: "Owner" }] });
Item.collection.findOneAndUpdate = async (filter, update, options) => {
  if (failure === "mongo") throw new Error("fixture");
  if (!write(filter, update)) return null;
  events.push("saved");
  return read({ _id: id }, options);
};
Item.collection.updateOne = async (filter, update) => ({ matchedCount: Number(write(filter, update)) });
Claim.collection.findOne = async (filter) => locked && matches({ itemId: id, status: locked }, filter) ? { _id: id } : null;
Claim.collection.distinct = async () => locked ? [id] : [];

function collection(kind) {
  return {
    async get() { return { ids: vectors[kind] ? [String(id)] : [] }; },
    async update({ ids, metadatas, embeddings }) {
      assert.equal(embeddings, undefined);
      assert.deepEqual(ids, [String(id)]);
      events.push(kind + ":metadata");
      if (failure === "metadata") throw new Error("fixture");
      vectors[kind] = metadatas[0];
    },
    async delete({ ids }) {
      assert.deepEqual(ids, [String(id)]);
      events.push(kind + ":delete");
      if (failure === "delete") throw new Error("fixture");
      delete vectors[kind];
    },
    async upsert({ ids, metadatas, embeddings }) {
      assert.deepEqual(ids, [String(id)]);
      assert.equal(embeddings[0].length, 3072);
      events.push(kind + ":upsert");
      if (failure === "upsert") throw new Error("fixture");
      vectors[kind] = metadatas[0];
    },
    async query() {
      return { ids: [[String(id)]], distances: [[0.01]], metadatas: [[vectors[kind]]] };
    },
  };
}

function embed(kind) {
  events.push(kind + ":embed");
  if (failure === "lost-lease") {
    // A worker resumed after its lease expired and a newer edit won.
    Object.assign(report, { editRevision: 2, textIndexRevision: 2, textIndexStatus: "SUCCEEDED", indexLeaseUntil: null });
    vectors.text = { revision: 2 };
  }
  if (failure === kind) throw new Error("fixture");
  return Array(3072).fill(0.1);
}
Object.assign(require("../src/config/gemini"), {
  generateEmbedding: () => embed("text"), generateImageEmbedding: () => embed("image"),
});
Object.assign(require("../src/config/chroma"), {
  getTextCollection: () => collection("text"), getExistingTextCollection: () => collection("text"),
  getImageCollection: () => collection("image"),
  getExistingImageCollection: () => collection("image"),
});
Object.assign(require("../src/config/cloudinary"), {
  isCloudinaryConfigured: () => true,
  cloudinary: {
    config: () => ({ cloud_name: "demo" }),
    uploader: {
      upload_stream: (_, done) => ({
        end() {
          events.push("uploaded");
          duringUpload?.();
          if (failure === "upload") return done(new Error("fixture"));
          done(null, { secure_url: newUrl, public_id: "lost-and-found/new" });
        },
      }),
      async destroy(publicId) {
        events.push("destroy:" + publicId);
        if (failure === "cleanup") throw new Error("fixture");
        return { result: "ok" };
      },
    },
  },
});
const { retryItemIndexing } = require("../src/services/itemIndexingService");
const app = express();
app.use(express.json());
app.use("/items", require("../src/routes/itemRoutes"));
app.use((error, req, res, next) => {
  res.sendStatus(["LIMIT_FILE_SIZE", "UNSUPPORTED_FILE_TYPE"].includes(error.code) ? 400 : 500);
});

before(async () => {
  global.fetch = async (url) => {
    assert.equal(String(url), newUrl);
    return new Response(require("./fixture-image"), { headers: { "Content-Type": "image/png" } });
  };
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
});
after(() => { global.fetch = originalFetch; server.close(); });

beforeEach(() => {
  pending.clear();
  events = [];
  vectors = { text: {}, image: {} };
  locked = failure = duringUpload = null;
  report = {
    _id: id, userId: owner, title: "Old bag", category: "Bags", type: "FOUND", status: "ACTIVE",
    description: "Canvas", location: "Old library", imageUrl: oldUrl, verificationQuestion: "Which mark?",
    imageIndexStatus: "SUCCEEDED", textIndexStatus: "SUCCEEDED", updatedAt: new Date(0),
  };
});

function request(path, user = owner, method = "GET", body) {
  const headers = user ? { Authorization: "Bearer " + jwt.sign({ userId: String(user) }, process.env.JWT_SECRET, { expiresIn: "5m" }) } : {};
  return originalFetch(`http://127.0.0.1:${server.address().port}/items/${path}`, { method, headers, body });
}
function form(fields, image) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.append(key, value);
  if (image) data.append("image", new Blob([image.size ? Buffer.alloc(image.size) : require("./fixture-image")], { type: image.type || "image/png" }), "photo.png");
  return data;
}
function patch(fields = {}, image, user = owner) {
  return request(id, user, "PATCH", form({ revision: report.editRevision || 0, ...fields }, image));
}
async function search(kind) {
  const res = kind === "image" ? await request("search/image", other, "POST", form({}, {})) : await request("search?q=unrelated", other);
  assert.equal(res.status, 200);
  return (await res.json()).items;
}
const move = { stateId: "in-19", city: "Bangalore", area: "East gate" };

test("owner edits text once, keeps legacy location and photo, and cannot overwrite from an old form", async () => {
  const mine = await (await request("mine")).json();
  assert.equal(mine.items[0].canEdit, true);
  assert.equal(mine.items[0].verificationQuestion, "Which mark?");
  const res = await patch({ title: " New bag ", description: "Blue", verificationQuestion: "Which zip?" });
  assert.equal(res.status, 200);
  assert.equal(report.title, "New bag");
  assert.equal(report.description, "Blue");
  assert.equal(report.location, "Old library");
  assert.equal(report.imageUrl, oldUrl);
  assert.equal(report.verificationQuestion, "Which zip?");
  assert.equal(report.editRevision, 1);
  assert.deepEqual(events, ["saved", "text:embed", "text:upsert"]);
  assert.equal((await patch({ title: "overwrite", revision: 0 })).status, 409);
  const detail = await (await request(id, other)).json();
  assert.equal(detail.item.editRevision, 1);
  assert.equal(detail.item.verificationQuestion, "Which zip?");
  assert.equal((await search("text")).length, 1);
  vectors.text.revision = 0;
  assert.deepEqual(await search("text"), []);
});

test("non-owners, anonymous callers, inactive reports and pending or accepted requests are blocked before upload", async () => {
  assert.equal((await patch({}, {}, null)).status, 401);
  assert.equal((await patch({}, {}, other)).status, 404);
  for (const status of ["RESOLVED", "HANDOVER_PENDING"]) {
    report.status = status;
    assert.equal((await patch({}, {})).status, 409);
  }
  report.status = "ACTIVE";
  for (locked of ["PENDING", "ACCEPTED"]) {
    assert.equal((await patch({ verificationQuestion: "Change?" }, {})).status, 409);
    assert.equal((await (await request("mine")).json()).items[0].canEdit, false);
  }
  assert.deepEqual(events, []);
});

test("reject protected inputs, invalid location, invalid image type, oversize or conflicting uploads", async () => {
  for (const key of ["userId", "acceptedClaimId", "type", "status", "imageUrl", "imagePublicId", "imageIndexStatus", "verificationAnswer", "$set"]) {
    assert.equal((await patch({ [key]: "forged" })).status, 400);
  }
  for (const input of [{ title: " " }, { area: "A" }, { ...move, stateId: "bad" }, { category: "bad" }]) {
    assert.equal((await patch(input)).status, 400);
  }
  for (const image of [{ type: "image/gif" }, { size: 5 * 1024 * 1024 + 1 }]) {
    assert.equal((await patch({}, image)).status, 400);
  }
  assert.equal((await patch({ removeImage: true }, {})).status, 400);
  assert.deepEqual(events, []);
});

test("question-only edit makes no provider call; LOST reports cannot set verification questions", async () => {
  assert.equal((await patch({ verificationQuestion: "" })).status, 200);
  assert.equal(report.verificationQuestion, "");
  assert.deepEqual(events, ["saved"]);
  report.type = "LOST";
  assert.equal((await patch({ verificationQuestion: "Test" })).status, 400);
  assert.equal((await patch({ title: "Keys" })).status, 200);
});

test("location and category changes update both metadata sets without re-embedding", async () => {
  assert.equal((await patch({ ...move, category: "Accessories" })).status, 200);
  assert.deepEqual(events, ["saved", "text:metadata", "image:metadata"]);
  assert.equal(report.location, "East gate, Bengaluru, Karnataka");
  assert.equal(vectors.text.location, report.location);
  for (const data of Object.values(vectors)) {
    assert.equal(data.stateId, "in-19");
    assert.equal(data.cityId, "bengaluru");
    assert.equal(data.category, "Accessories");
    assert.equal(data.revision, 1);
  }
});

test("replacement persists before old photo cleanup, updates only the image, and survives cleanup failure", async () => {
  failure = "cleanup";
  assert.equal((await patch({}, {})).status, 200);
  assert.equal(report.imageUrl, newUrl);
  assert.equal(report.imagePublicId, "lost-and-found/new");
  assert.deepEqual(events, ["uploaded", "saved", "destroy:lost-and-found/old", "image:embed", "image:upsert"]);
  assert.equal(pending.size, 1);
  failure = null;
  const { processCleanup } = require("../src/services/reportCleanupService");
  assert.equal(await processCleanup([...pending.values()][0]), true);
  assert.equal(pending.size, 0);
  assert.equal(events.at(-1), "destroy:lost-and-found/old");
  const [match] = await search("image");
  assert.equal(match.imageUrl, newUrl);
  assert.equal(match.imageIndexRevision, undefined);
  assert.equal(match.imagePublicId, undefined);
  assert.equal(match.imageIndexStatus, undefined);
});

test("failed image deletion hides obsolete matches, and recovery deletes only that image vector once", async () => {
  failure = "delete";
  const res = await patch({ removeImage: true });
  assert.equal(res.status, 200);
  assert.match((await res.json()).message, /recovery/);
  assert.equal(report.imageUrl, undefined);
  assert.equal(report.imageIndexStatus, "FAILED");
  assert.deepEqual(await search("image"), []);
  failure = null;
  events = [];
  await retryItemIndexing({ ...report });
  await retryItemIndexing({ ...report });
  assert.equal(report.imageIndexStatus, "NOT_APPLICABLE");
  assert.deepEqual(events, ["image:delete"]);
  assert.equal(vectors.image, undefined);
});

test("new request or handover during upload wins and only the unused upload is discarded", async () => {
  duringUpload = () => { report.requestRevision = 1; };
  assert.equal((await patch({}, {})).status, 409);
  duringUpload = () => { report.status = "HANDOVER_PENDING"; };
  assert.equal((await patch({}, {})).status, 409);
  assert.equal(report.imageUrl, oldUrl);
  assert.deepEqual(events, ["uploaded", "destroy:lost-and-found/new", "uploaded", "destroy:lost-and-found/new"]);
});

test("upload and database failures leave the original intact", async () => {
  failure = "upload";
  assert.equal((await patch({}, {})).status, 502);
  failure = "mongo";
  assert.equal((await patch({}, {})).status, 500);
  assert.equal(report.imageUrl, oldUrl);
  assert.deepEqual(events, ["uploaded", "uploaded", "destroy:lost-and-found/new"]);
});

test("failed text embedding is hidden, recoverable, and a stale retry cannot replace newer data", async () => {
  failure = "text";
  assert.equal((await patch({ title: "Edited" })).status, 200);
  assert.equal(report.textIndexStatus, "FAILED");
  const stale = { ...report };
  failure = null;
  assert.deepEqual(await search("text"), []);
  await retryItemIndexing({ ...report });
  assert.equal(report.textIndexStatus, "SUCCEEDED");
  assert.equal((await search("text")).length, 1);
  assert.equal((await patch({ title: "Latest" })).status, 200);
  events = [];
  await retryItemIndexing(stale);
  assert.deepEqual(events, []);
});

test("failed photo replacement is not relabeled by a later location change", async () => {
  failure = "upsert";
  assert.equal((await patch({}, {})).status, 200);
  assert.equal(report.imageIndexStatus, "FAILED");
  failure = null;
  assert.deepEqual(await search("image"), []);
  events = [];
  await patch(move);
  assert.deepEqual(events, ["saved", "text:metadata"]);
  await retryItemIndexing({ ...report });
  assert.equal(vectors.image.cityId, "bengaluru");
  assert.equal((await search("image")).length, 1);
});

test("metadata retries never call Gemini for existing vectors", async () => {
  failure = "metadata";
  await patch(move);
  assert.equal(report.textIndexStatus, "FAILED");
  assert.equal(report.imageIndexStatus, "FAILED");
  failure = null;
  events = [];
  await retryItemIndexing({ ...report });
  assert.deepEqual(events, ["text:metadata", "image:metadata"]);
  assert.equal(report.imageIndexStatus, "SUCCEEDED");
});

test("a superseded worker cannot upsert or finalize an obsolete revision", async () => {
  failure = "lost-lease";
  assert.equal((await patch({ title: "First edit" })).status, 200);
  assert.deepEqual(events, ["saved", "text:embed"]);
  assert.equal(report.textIndexRevision, 2);
  assert.equal(report.textIndexStatus, "SUCCEEDED");
  assert.equal(vectors.text.revision, 2);
});

test("failed photo work retries independently and never discards a shared image", async () => {
  const { discardUnusedImage } = require("../src/services/reportImageService");
  assert.equal(await discardUnusedImage({ imageUrl: oldUrl }), true);
  assert.deepEqual(events, []);
  failure = "image";
  const response = await patch({ title: "New report" }, {});
  assert.equal(response.status, 200);
  assert.equal(report.textIndexStatus, "SUCCEEDED");
  assert.equal(report.imageIndexStatus, "FAILED");
  failure = null;
  events = [];
  await retryItemIndexing({ ...report });
  assert.deepEqual(events, ["image:embed", "image:upsert"]);
});
