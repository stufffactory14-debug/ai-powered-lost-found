const mongoose = require("mongoose");
const Item = require("../models/Item");
const ReportCleanup = require("../models/ReportCleanup");
const { getExistingTextCollection, getExistingImageCollection } = require("../config/vectorStore");
const { vectorDeadline } = require("./providerDeadline");
const { discardUnusedImage } = require("./reportImageService");

function photoTask({ imageUrl, imagePublicId }) {
  return { kind: "photo", imageUrl, imagePublicId };
}

async function processCleanup(task) {
  try {
    if (task.kind === "photo") {
      if (!await discardUnusedImage(task)) throw new Error("Unrecognized photo.");
    } else {
      if (await Item.exists({ _id: task.itemId })) throw new Error("Report still present.");
      const getCollection = task.kind === "text" ? getExistingTextCollection : getExistingImageCollection;
      try {
        const collection = await getCollection(vectorDeadline());
        await collection.delete({ ids: [String(task.itemId)] });
      } catch (error) {
        if (error.name !== "ChromaNotFoundError") throw error;
      }
    }
    await ReportCleanup.deleteOne({ _id: task._id });
    return true;
  } catch {
    // Failure to acknowledge is safe. The next run can repeat this deletion.
    console.warn("External cleanup pending:", task.kind);
    await ReportCleanup.updateOne({ _id: task._id }, { $inc: { attempts: 1 } }).catch(() => {});
    return false;
  }
}

// Commit the cleanup intent with the report write. Never contact providers
// inside a transaction callback, which MongoDB can execute more than once.
async function saveWithCleanup(item, deleteReport, save) {
  const tasks = deleteReport ? ["text", "image"].map((kind) => ({ kind, itemId: item._id })) : [];
  if (item.imageUrl) tasks.push(photoTask(item));
  const { result, pending } = await mongoose.connection.transaction(async (session) => {
    const result = await save(session);
    const pending = result ? await ReportCleanup.create(tasks, { session, ordered: true }) : [];
    return { result, pending };
  });
  await Promise.all(pending.map(processCleanup));
  return result;
}

async function discardFailedUpload(upload) {
  try {
    const task = await ReportCleanup.create(photoTask(upload));
    await processCleanup(task);
  } catch {
    // The database may be down or commit outcome unknown. Never blindly destroy.
    console.warn("Could not record unused upload. Check Cloudinary after database recovery.");
  }
}

module.exports = { saveWithCleanup, processCleanup, discardFailedUpload };
