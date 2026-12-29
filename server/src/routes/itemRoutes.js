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
const upload = require("../middleware/uploadMiddleware");
const { endpointLimit } = require("../middleware/rateLimit");

const router = express.Router();

router.get("/search", endpointLimit("TEXT_SEARCH", 5, 30), searchItems);
router.post("/search/image", authenticate, endpointLimit("IMAGE_SEARCH", 10, 12, true), upload.single("image"), searchItemsByImage);
router.get("/mine", authenticate, getMyItems);
router.get("/stats", authenticate, getItemStats);
router.get("/locations", getItemLocationCatalog);
router.get("/", getItems);
router.post("/", authenticate, endpointLimit("ITEM_CREATE", 60, 10, true), upload.single("image"), createItem);
router.patch("/:id/status", authenticate, resolveMyItem);
router.patch("/:id", authenticate, endpointLimit("ITEM_EDIT", 60, 20, true), upload.single("image"), editReport);
router.delete("/:id", authenticate, deleteMyItem);
router.get("/:id", (req, res, next) => {
  if (req.headers.authorization) return authenticate(req, res, next);
  return next();
}, getItemById);

module.exports = router;
