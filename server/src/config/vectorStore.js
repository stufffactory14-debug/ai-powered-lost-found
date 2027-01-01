const mongoose = require("mongoose");
const { atlasCollection } = require("../services/atlasVectorStore");

function vectorProvider(env = process.env) {
  const name = env.VECTOR_STORE_PROVIDER ?? "atlas";
  if (name !== "chroma" && name !== "atlas") {
    throw Object.assign(new Error("Unknown vector store"), { configKey: "VECTOR_STORE_PROVIDER" });
  }
  return name;
}

// Retain the small subset of Chroma's collection interface used by the app.
// No provider switching on failures: writes and reads must target the same store.
function collection(kind, method, signal) {
  if (vectorProvider() === "atlas") return atlasCollection(mongoose.connection.db, kind, signal);
  return require("./chroma")[method](signal);
}

module.exports = {
  vectorProvider,
  getTextCollection: (signal) => collection("text", "getTextCollection", signal),
  getImageCollection: (signal) => collection("image", "getImageCollection", signal),
  getExistingTextCollection: (signal) => collection("text", "getExistingTextCollection", signal),
  getExistingImageCollection: (signal) => collection("image", "getExistingImageCollection", signal),
};
