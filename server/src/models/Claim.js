const mongoose = require("mongoose");

const claimSchema = new mongoose.Schema({
  itemId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    ref: "Item",
  },
  claimedBy: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    ref: "User",
  },
  verificationAnswer: {
    type: String,
    required() { return this.kind !== "RECOVERY_REQUEST"; },
    trim: true,
    maxlength: 500,
  },
  kind: {
    type: String,
    enum: ["OWNERSHIP_CLAIM", "RECOVERY_REQUEST"],
    default: "OWNERSHIP_CLAIM",
  },
  finderMessage: {
    type: String,
    trim: true,
    maxlength: 500,
    required() { return this.kind === "RECOVERY_REQUEST"; },
  },
  ownerContactConsentAt: Date,
  requesterContactConsentAt: Date,
  status: {
    type: String,
    enum: ["PENDING", "ACCEPTED", "REJECTED"],
    default: "PENDING",
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  reviewedAt: {
    type: Date,
    default: null,
  },
  clarificationQuestion: {
    type: String,
    trim: true,
    maxlength: 500,
    default: null,
  },
  clarificationRequestedAt: {
    type: Date,
    default: null,
  },
  clarificationReply: {
    type: String,
    trim: true,
    maxlength: 1000,
    default: null,
  },
  clarificationRepliedAt: {
    type: Date,
    default: null,
  },
});

const Claim = mongoose.model("Claim", claimSchema);

module.exports = Claim;
