const express = require("express");
const authenticate = require("../middleware/authMiddleware");
const {
  createClaim,
  getReceivedClaims,
  getMyClaims,
  requestClarification,
  replyToClarification,
  reviewClaim,
  getHandover,
  consentToContact,
  confirmReceipt,
} = require("../controllers/claimController");

const router = express.Router();

router.post("/", authenticate, createClaim);
router.get("/received", authenticate, getReceivedClaims);
router.get("/mine", authenticate, getMyClaims);
router.post("/:claimId/clarification-request", authenticate, requestClarification);
router.post("/:claimId/clarification-reply", authenticate, replyToClarification);
router.patch("/:claimId/review", authenticate, reviewClaim);
router.get("/:claimId/handover", authenticate, getHandover);
router.post("/:claimId/contact-consent", authenticate, consentToContact);
router.post("/:claimId/confirm-receipt", authenticate, confirmReceipt);

module.exports = router;
