const express = require("express");
const authenticate = require("../middleware/authMiddleware");
const validate = require("../middleware/validateRequest");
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

router.use(authenticate);
router.post("/", validate({ body: {
  itemId: 24, kind: 20, verificationAnswer: 500, finderMessage: 500,
  reportRevision: (value) => Number.isSafeInteger(value) && value >= 0,
} }), createClaim);
router.get("/received", validate(), getReceivedClaims);
router.get("/mine", validate(), getMyClaims);
router.post("/:claimId/clarification-request", validate({ body: { question: 500 } }), requestClarification);
router.post("/:claimId/clarification-reply", validate({ body: { reply: 1000 } }), replyToClarification);
router.patch("/:claimId/review", validate({ body: { status: 8 } }), reviewClaim);
router.get("/:claimId/handover", validate(), getHandover);
router.post("/:claimId/contact-consent", validate(), consentToContact);
router.post("/:claimId/confirm-receipt", validate(), confirmReceipt);

module.exports = router;
