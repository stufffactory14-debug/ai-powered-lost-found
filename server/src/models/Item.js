const mongoose = require("mongoose");

const itemSchema = new mongoose.Schema(
  {
    title: {
      maxlength: 200,
      type: String,
      required: true,
      trim: true,
    },
    description: {
      maxlength: 5000,
      type: String,
      required: true,
      trim: true,
    },
    category: {
      maxlength: 80,
      type: String,
      required: true,
      trim: true,
    },
    type: {
      type: String,
      required: true,
      enum: ["LOST", "FOUND"],
    },
    status: {
      type: String,
      required: true,
      enum: ["ACTIVE", "HANDOVER_PENDING", "RESOLVED"],
      default: "ACTIVE",
    },
    acceptedClaimId: { type: mongoose.Schema.Types.ObjectId, ref: "Claim", select: false },
    requestRevision: { type: Number, select: false },
    editRevision: Number,
    handoverCompletedAt: Date,
    imageUrl: {
      type: String,
      trim: true,
    },
    imagePublicId: { type: String, select: false },
    location: {
      maxlength: 300,
      type: String,
      required: true,
      trim: true,
    },
    stateId: { type: String, match: /^in-\d{2}$/ },
    state: { type: String, trim: true },
    cityId: { type: String, maxlength: 160 },
    city: { type: String, trim: true, maxlength: 80 },
    area: { type: String, trim: true, maxlength: 120 },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      ref: "User",
    },
    verificationQuestion: {
      maxlength: 500,
      type: String,
      trim: true,
    },
    indexLeaseUntil: { type: Date, select: false },
    // Each confirmation applies only to the corresponding text or photo version.
    textAIConfirmed: { type: Boolean, select: false },
    imageAIConfirmed: { type: Boolean, select: false },
    textIndexRevision: Number,
    textIndexOperation: { type: String, enum: ["EMBED", "METADATA", "INSERT_MISSING"] },
    textIndexStatus: {
      type: String,
      enum: ["PENDING", "SUCCEEDED", "FAILED", "SKIPPED"],
      default: "PENDING",
    },
    textIndexAttempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    textIndexedAt: {
      type: Date,
    },
    textIndexLastAttemptAt: {
      type: Date,
    },
    textIndexLastErrorCode: {
      type: String,
      select: false,
    },
    imageIndexRevision: Number,
    imageIndexOperation: { type: String, enum: ["EMBED", "METADATA", "DELETE"] },
    imageIndexStatus: {
      type: String,
      enum: ["NOT_APPLICABLE", "PENDING", "SUCCEEDED", "FAILED", "SKIPPED"],
      default: "NOT_APPLICABLE",
    },
    imageIndexAttempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    imageIndexedAt: {
      type: Date,
    },
    imageIndexLastAttemptAt: {
      type: Date,
    },
    imageIndexLastErrorCode: {
      type: String,
      select: false,
    },
  },
  { timestamps: true },
);

itemSchema.index({ status: 1, createdAt: -1, _id: -1 });
itemSchema.index({ status: 1, stateId: 1, createdAt: -1, _id: -1 });
itemSchema.index({ status: 1, stateId: 1, cityId: 1, createdAt: -1, _id: -1 });

const Item = mongoose.model("Item", itemSchema);

module.exports = Item;
