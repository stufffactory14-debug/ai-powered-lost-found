const mongoose = require("mongoose");

// Each entry describes one idempotent deletion. No report text or user data.
const schema = new mongoose.Schema({
  kind: { type: String, enum: ["text", "image", "photo"], required: true },
  itemId: { type: mongoose.Schema.Types.ObjectId, required() { return this.kind !== "photo"; } },
  imageUrl: { type: String, required() { return this.kind === "photo"; } },
  imagePublicId: String,
  attempts: { type: Number, default: 0 },
}, { timestamps: true });

module.exports = mongoose.model("ReportCleanup", schema);
