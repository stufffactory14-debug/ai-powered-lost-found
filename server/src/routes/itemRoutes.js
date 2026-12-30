const express = require("express");
const {
  createItem,
  deleteMyItem,
  getMyItems,
  getItemById,
  getItemLocationCatalog,
  getItemStats,
  getItems,
  resolveMyItem,
  searchItems,
  searchItemsByImage,
} = require("../controllers/itemController");
const authenticate = require("../middleware/authMiddleware");
const { editReport } = require("../controllers/reportEditController");
const { readUpload, checkImage } = require("../middleware/uploadMiddleware");
const { endpointLimit } = require("../middleware/rateLimit");
const validate = require("../middleware/validateRequest");

const router = express.Router();
const location = { stateId: 5, city: 80, cityId: 160 };
const search = { ...location, limit: (value) => typeof value === "string" && /^[1-9]\d{0,2}$/.test(value) };
const report = { title: 200, description: 5000, category: 80, verificationQuestion: 500, stateId: 5, city: 80, area: 120 };
const edit = {
  ...report,
  revision: (v) => typeof v === "string" || Number.isSafeInteger(v),
  removeImage: (v) => v === true || v === "true",
};

router.get("/search", endpointLimit("TEXT_SEARCH", 5, 30), validate({ query: { ...search, q: 2000, category: 80 } }), searchItems);
router.post("/search/image", authenticate, endpointLimit("IMAGE_SEARCH", 10, 12, true),
  readUpload, validate({ query: search }), checkImage, searchItemsByImage);
router.get("/mine", authenticate, validate({ query: { type: 5, status: 16 } }), getMyItems);
router.get("/stats", authenticate, validate(), getItemStats);
router.get("/locations", validate(), getItemLocationCatalog);
router.get("/", validate({ query: {
  ...location, type: 5, category: 80, location: 300, status: 16, q: 100, pageSize: 2, cursor: 66,
} }), getItems);
router.post("/", authenticate, endpointLimit("ITEM_CREATE", 60, 10, true),
  readUpload, validate({ body: { ...report, type: 5, location: 300 } }), checkImage, createItem);
router.patch("/:id/status", authenticate, validate({ body: { status: 8 } }), resolveMyItem);
router.patch("/:id", authenticate, endpointLimit("ITEM_EDIT", 60, 20, true),
  readUpload, validate({ body: edit }), checkImage, editReport);
router.delete("/:id", authenticate, validate(), deleteMyItem);
router.get("/:id", (req, res, next) => {
  if (req.headers.authorization !== undefined) return authenticate(req, res, next);
  return next();
}, validate(), getItemById);

module.exports = router;
