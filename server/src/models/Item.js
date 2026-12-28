const mongoose = require("mongoose");

const itemSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    category: {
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
    handoverCompletedAt: Date,
    imageUrl: {
      type: String,
      trim: true,
    },
    location: {
      type: String,
      required: true,
      trim: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      ref: "User",
    },
    verificationQuestion: {
      type: String,
      trim: true,
    },
    textIndexStatus: {
      type: String,
      enum: ["PENDING", "SUCCEEDED", "FAILED"],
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
    imageIndexStatus: {
      type: String,
      enum: ["NOT_APPLICABLE", "PENDING", "SUCCEEDED", "FAILED"],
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

const Item = mongoose.model("Item", itemSchema);

module.exports = Item;
