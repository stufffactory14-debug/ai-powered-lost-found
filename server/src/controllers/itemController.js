const { allowGemini, confirmed, eligibleText } = require("../config/aiPolicy");
const mongoose = require("mongoose");
const { vectorDeadline, searchSignal } = require("../services/providerDeadline");
const { mergeTextMatches } = require("../services/itemTextMatchingService");
const { locationCatalog, parseLocationSelection, parseReportLocation, chromaLocationFilter } = require("../services/itemLocationService");
const { newestFirst, parseItemPage, encodeItemCursor } = require("../services/itemPagination");
const Item = require("../models/Item");
const Claim = require("../models/Claim");
const { isCloudinaryConfigured } = require("../config/cloudinary");
const { uploadImage } = require("../services/reportImageService");
const { saveWithCleanup, discardFailedUpload } = require("../services/reportCleanupService");
const { ALLOWED_IMAGE_MIME_TYPES } = require("../services/itemImageEmbeddingService");
const { indexItem, noActiveIndexLease } = require("../services/itemIndexingService");
const {
  ALLOWED_CATEGORIES,
  categorizeItem,
} = require("../services/itemCategorizationService");
const {
  EMBEDDING_DIMENSION,
  generateEmbedding,
  generateImageEmbedding,
} = require("../config/gemini");
const { getExistingTextCollection, getExistingImageCollection } = require("../config/vectorStore");

const ITEM_TYPES = ["LOST", "FOUND"];
const ITEM_STATUSES = ["ACTIVE", "RESOLVED"];
const PUBLIC_ITEM_FIELDS = "_id title description category type status imageUrl location stateId state cityId city area userId createdAt updatedAt";
const MAX_BROWSE_QUERY_LENGTH = 100;
const DEFAULT_SEARCH_LIMIT = 10;
const MAX_SEARCH_LIMIT = 50;
const MAX_SEARCH_QUERY_LENGTH = 500;
const DEFAULT_SEARCH_MAX_DISTANCE = 0.75;
const DEFAULT_IMAGE_SEARCH_LIMIT = 10;
const MAX_IMAGE_SEARCH_LIMIT = 50;
const DEFAULT_IMAGE_SEARCH_MAX_DISTANCE = 0.75;

function hasRequiredFields(...fields) {
  return fields.every((field) => typeof field === "string" && field.trim());
}

async function createItem(req, res) {
  const body = req.body || {};
  const {
    title,
    description,
    category,
    type,
    verificationQuestion,
  } = body;

  if (!hasRequiredFields(title, description, category, type)) {
    return res.status(400).json({
      success: false,
      message: "Title, description, category, type, and location are required.",
    });
  }

  const reportLocation = parseReportLocation(body);
  if (reportLocation.error) {
    return res.status(400).json({ success: false, message: reportLocation.error });
  }

  if (!Item.schema.path("type").enumValues.includes(type)) {
    return res.status(400).json({
      success: false,
      message: "Type must be LOST or FOUND.",
    });
  }

  const submittedCategory = category.trim();
  if (!ALLOWED_CATEGORIES.includes(submittedCategory)) {
    return res.status(400).json({
      success: false,
      message: `Category must be one of: ${ALLOWED_CATEGORIES.join(", ")}.`,
    });
  }

  let upload;
  let item;
  try {
    let itemCategory = submittedCategory;

    const approved = confirmed(body.aiConfirmed) && eligibleText(title, description) && category.trim() !== "Documents";
    const useAI = allowGemini() && approved;
    if (useAI) {
      try {
        const categorized = await categorizeItem({ title, description });
        if (ALLOWED_CATEGORIES.includes(categorized?.category)) itemCategory = categorized.category;
      } catch {
        // Keep the validated category when Gemini is unavailable.
      }
    }

    if (req.file) {
      if (!isCloudinaryConfigured()) {
        return res.status(500).json({
          success: false,
          message: "Image upload service is not configured.",
        });
      }

      upload = await uploadImage(req.file.buffer);
    }

    const imageUrl = upload?.imageUrl;
    const indexEligible = useAI && itemCategory !== "Documents";
    item = await Item.create({
      title,
      description,
      category: itemCategory,
      type,
      ...reportLocation.fields,
      verificationQuestion,
      imageUrl,
      imagePublicId: upload?.imagePublicId,
      userId: req.userId,
      textAIConfirmed: indexEligible,
      imageAIConfirmed: Boolean(imageUrl && indexEligible),
      textIndexStatus: indexEligible ? "PENDING" : "SKIPPED",
      imageIndexStatus: !imageUrl ? "NOT_APPLICABLE" : indexEligible ? "PENDING" : "SKIPPED",
    });

    let indexing;
    try {
      indexing = await indexItem(item);
    } catch (indexingError) {
      // MongoDB is already the source of truth. Keep the item and expose only
      // a safe recovery message if status persistence itself fails.
      console.error("Item indexing coordination failed:", indexingError.name || "Error");
      indexing = {
        text: { status: "FAILED", errorCode: "INDEXING_COORDINATION_FAILED" },
        image: { status: imageUrl ? "FAILED" : "NOT_APPLICABLE", errorCode: "INDEXING_COORDINATION_FAILED" },
      };
    }

    const itemData = typeof item.toObject === "function" ? item.toObject() : { ...item };
    delete itemData.imagePublicId;
    delete itemData.textAIConfirmed;
    delete itemData.imageAIConfirmed;
    delete itemData.textIndexLastErrorCode;
    delete itemData.imageIndexLastErrorCode;

    return res.status(201).json({
      success: true,
      item: itemData,
      indexing,
      message: ["SUCCEEDED", "SKIPPED"].includes(indexing.text.status)
        && ["SUCCEEDED", "NOT_APPLICABLE", "SKIPPED"].includes(indexing.image.status)
        ? "Item created successfully."
        : "Item created successfully, but indexing requires recovery.",
    });
  } catch (error) {
    if (upload && !item) await discardFailedUpload(upload);
    console.error("Item creation failed.");
    return res.status(500).json({
      success: false,
      message: "Unable to confirm the report. Check My Items before retrying.",
    });
  }
}

function validateQueryValue(value, allowedValues, fieldName) {
  if (value === undefined) {
    return null;
  }

  if (typeof value !== "string" || !allowedValues.includes(value)) {
    return `${fieldName} must be one of: ${allowedValues.join(", ")}.`;
  }

  return null;
}

function safeUserPopulate() {
  return { path: "userId", select: "name" };
}

function getItemLocationCatalog(req, res) {
  return res.set("Cache-Control", "public, max-age=86400")
    .json({ success: true, locations: locationCatalog });
}

async function getItems(req, res) {
  const { type, category, location, status, q } = req.query;
  const typeError = validateQueryValue(type, ITEM_TYPES, "type");
  const statusError = validateQueryValue(status, ["ACTIVE"], "status");
  const selected = parseLocationSelection(req.query);
  const page = parseItemPage(req.query);
  const keywordError = q !== undefined && (typeof q !== "string" || q.length > MAX_BROWSE_QUERY_LENGTH)
    ? `q must be a string of ${MAX_BROWSE_QUERY_LENGTH} characters or fewer.`
    : null;

  const error = typeError || statusError || selected.error || page.error || keywordError;
  if (error) {
    return res.status(400).json({
      success: false,
      message: error,
    });
  }

  const filter = { status: "ACTIVE", ...selected.fields };
  if (type) filter.type = type;
  if (typeof category === "string" && category.trim()) filter.category = category.trim();
  if (typeof location === "string" && location.trim()) filter.location = location.trim();
  const clauses = [];
  if (q?.trim()) {
    // Treat a browse keyword as literal text and search before taking the page.
    const literal = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    clauses.push({ $or: ["title", "description", "location"].map((field) => ({ [field]: literal })) });
  }
  if (page.before) clauses.push(page.before);
  if (clauses.length) filter.$and = clauses;

  try {
    const rows = await Item.find(filter, PUBLIC_ITEM_FIELDS)
      .sort(newestFirst)
      .limit(page.size + 1)
      .populate(safeUserPopulate());

    const items = rows.slice(0, page.size);
    const hasMore = rows.length > page.size;
    return res.status(200).json({
      success: true,
      items,
      pagination: { pageSize: page.size, hasMore, nextCursor: hasMore ? encodeItemCursor(items.at(-1)) : null },
    });
  } catch (error) {
    console.error("Item list failed:", error.name);
    return res.status(500).json({
      success: false,
      message: "Unable to fetch items.",
    });
  }
}

async function getItemStats(req, res) {
  try {
    const reportStatuses = { $in: ITEM_STATUSES };
    const [lost, found, active, resolved] = await Promise.all([
      Item.countDocuments({ type: "LOST", status: reportStatuses }),
      Item.countDocuments({ type: "FOUND", status: reportStatuses }),
      Item.countDocuments({ userId: req.userId, status: "ACTIVE" }),
      Item.countDocuments({ status: "RESOLVED" }),
    ]);
    return res.status(200).json({ success: true, counts: { lost, found, active, resolved } });
  } catch (error) {
    console.error("Item statistics lookup failed:", error.name || "Error");
    return res.status(500).json({ success: false, message: "Unable to fetch item statistics." });
  }
}

async function getMyItems(req, res) {
  const typeError = validateQueryValue(req.query.type, ITEM_TYPES, "type");
  const statusError = validateQueryValue(req.query.status, [...ITEM_STATUSES, "HANDOVER_PENDING"], "status");
  if (typeError || statusError) return res.status(400).json({ success: false, message: typeError || statusError });

  try {
    const filter = { userId: req.userId, status: req.query.status || "ACTIVE" };
    if (req.query.type) filter.type = req.query.type;
    const reports = await Item.find(filter, `${PUBLIC_ITEM_FIELDS} verificationQuestion editRevision handoverCompletedAt`)
      .sort({ createdAt: -1 });
    const activeIds = reports.filter((item) => item.status === "ACTIVE").map((item) => item._id);
    const locked = activeIds.length ? await Claim.distinct("itemId", {
      itemId: { $in: activeIds }, status: { $in: ["PENDING", "ACCEPTED"] },
    }) : [];
    const lockedIds = new Set(locked.map(String));
    const items = reports.map((item) => ({
      ...(item.toObject ? item.toObject() : item),
      canEdit: item.status === "ACTIVE" && !lockedIds.has(String(item._id)),
    }));
    return res.status(200).json({ success: true, items });
  } catch (error) {
    console.error("Owned item lookup failed:", error.name || "Error");
    return res.status(500).json({ success: false, message: "Unable to fetch your items." });
  }
}

async function resolveMyItem(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) return res.status(400).json({ success: false, message: "Invalid item ID." });
  if (req.body?.status !== "RESOLVED") return res.status(400).json({ success: false, message: "Status must be RESOLVED." });
  try {
    const item = await Item.findOneAndUpdate(
      { _id: id, userId: req.userId, status: "ACTIVE" },
      { $set: { status: "RESOLVED" } },
      { new: true },
    );
    if (!item) return res.status(404).json({ success: false, message: "Active item not found or not owned by you." });
    return res.status(200).json({ success: true, item });
  } catch (error) {
    console.error("Item resolution failed:", error.name || "Error");
    return res.status(500).json({ success: false, message: "Unable to resolve item." });
  }
}

async function deleteMyItem(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) return res.status(400).json({ success: false, message: "Invalid item ID." });
  try {
    const item = await Item.findOne({ _id: id, userId: req.userId }, "+requestRevision +imagePublicId");
    if (!item) return res.status(404).json({ success: false, message: "Item not found or not owned by you." });
    if (item.status === "HANDOVER_PENDING") return res.status(409).json({ success: false, message: "An item in handover cannot be deleted." });
    const claimCount = await Claim.countDocuments({ itemId: id });
    if (claimCount > 0) return res.status(409).json({ success: false, message: "Items with claims cannot be deleted." });

    const deleted = await saveWithCleanup(item, true, async (session) => {
      const result = await Item.deleteOne({
        _id: id, userId: req.userId, status: item.status, acceptedClaimId: null,
        requestRevision: item.requestRevision ?? null, editRevision: item.editRevision ?? null,
        ...noActiveIndexLease(),
      }, { session });
      return result.deletedCount === 1;
    });
    if (!deleted) return res.status(409).json({ success: false, message: "The report changed or is being indexed. Refresh and try again." });
    return res.status(200).json({ success: true, message: "Item deleted." });
  } catch (error) {
    console.error("Item deletion failed:", error.name || "Error");
    return res.status(500).json({ success: false, message: "Unable to confirm deletion. Refresh My Items before retrying." });
  }
}

async function getItemById(req, res) {
  const { id } = req.params;

  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({
      success: false,
      message: "Invalid item ID.",
    });
  }

  try {
    const fields = req.userId ? `${PUBLIC_ITEM_FIELDS} verificationQuestion editRevision` : PUBLIC_ITEM_FIELDS;
    const item = await Item.findById(id, fields).populate(safeUserPopulate());

    if (!item) {
      return res.status(404).json({
        success: false,
        message: "Item not found.",
      });
    }

    if (item.status !== "ACTIVE" && userIdString(item.userId) !== String(req.userId)) {
      const accepted = req.userId && await Claim.exists({ itemId: item._id, claimedBy: req.userId, status: "ACCEPTED" });
      if (!accepted) return res.status(404).json({ success: false, message: "Item not found." });
    }

    return res.status(200).json({ success: true, item });
  } catch (error) {
    console.error("Item detail failed:", error.name);
    return res.status(500).json({
      success: false,
      message: "Unable to fetch item.",
    });
  }
}

function getSearchLimit() {
  const configuredDefault = Number.parseInt(process.env.SEMANTIC_SEARCH_DEFAULT_LIMIT, 10);
  const configuredMaximum = Number.parseInt(process.env.SEMANTIC_SEARCH_MAX_LIMIT, 10);
  const defaultLimit = Number.isInteger(configuredDefault) && configuredDefault > 0
    ? configuredDefault
    : DEFAULT_SEARCH_LIMIT;
  const maximum = Number.isInteger(configuredMaximum) && configuredMaximum > 0
    ? configuredMaximum
    : MAX_SEARCH_LIMIT;

  return { defaultLimit: Math.min(defaultLimit, maximum), maximum };
}

function getSearchMaxDistance() {
  const configuredDistance = Number.parseFloat(process.env.SEMANTIC_SEARCH_MAX_DISTANCE);

  return Number.isFinite(configuredDistance) && configuredDistance >= 0
    ? configuredDistance
    : DEFAULT_SEARCH_MAX_DISTANCE;
}

// Previously indexed reports have no revision on either side. Edited reports
// must match the specific vector returned, even if a search raced the edit.
function currentVectorItem(item, kind, metadata) {
  const data = item.toObject ? item.toObject() : { ...item };
  const revision = data[`${kind}IndexRevision`];
  const status = data[`${kind}IndexStatus`];
  if ((revision ?? null) !== (metadata?.revision ?? null)) return null;
  if (status && status !== "SUCCEEDED" && !item.$isDefault?.(`${kind}IndexStatus`)) return null;
  delete data[`${kind}IndexRevision`];
  delete data[`${kind}IndexStatus`];
  return data;
}

// Vector collections include inactive and superseded reports. Leave room for MongoDB
// eligibility checks in one bounded nearest-neighbor request.
function candidateWindow(limit) {
  return Math.min(100, limit + Math.max(limit, 5));
}

async function queryVectors(embedding, getCollection, fields, limit, signal) {
  signal.throwIfAborted();
  const collection = await getCollection(vectorDeadline(signal));
  const result = await collection.query({
    queryEmbeddings: [embedding],
    nResults: limit,
    include: ["metadatas", "distances"],
    ...chromaLocationFilter(fields),
  });
  const ids = result.ids?.[0];
  const distances = result.distances?.[0];
  if (!Array.isArray(ids) || !Array.isArray(distances) || ids.length !== distances.length
    || !distances.every(Number.isFinite)) throw new Error("Invalid vector response.");
  return result;
}

async function searchItems(req, res) {
  const query = typeof req.query.q === "string" ? req.query.q.trim() : "";

  if (!query) {
    return res.status(400).json({
      success: false,
      message: "Search query q is required.",
    });
  }

  const maxQueryLength = Number.parseInt(process.env.SEMANTIC_SEARCH_MAX_QUERY_LENGTH, 10) || MAX_SEARCH_QUERY_LENGTH;
  if (query.length > maxQueryLength) {
    return res.status(400).json({
      success: false,
      message: `Search query must be ${maxQueryLength} characters or fewer.`,
    });
  }

  const { defaultLimit, maximum } = getSearchLimit();
  const rawLimit = req.query.limit;
  const limit = rawLimit === undefined ? defaultLimit : Number(rawLimit);

  if (!Number.isInteger(limit) || limit < 1 || limit > maximum) {
    return res.status(400).json({
      success: false,
      message: `limit must be an integer between 1 and ${maximum}.`,
    });
  }

  const selected = parseLocationSelection(req.query);
  if (selected.error) return res.status(400).json({ success: false, message: selected.error });
  const activeItems = { status: "ACTIVE", ...selected.fields };
  if (req.query.category?.trim()) activeItems.category = req.query.category.trim();

  const signal = searchSignal(res);
  let result;
  const useAI = allowGemini() && confirmed(req.query.aiConfirmed) && eligibleText(query)
    && req.query.category?.trim() !== "Documents";
  if (useAI) {
    try {
      const embedding = await generateEmbedding(query, signal);
      result = await queryVectors(embedding, getExistingTextCollection, activeItems, candidateWindow(limit), signal);
    } catch {
      if (signal.aborted) return;
      console.warn("Semantic search unavailable. Using lexical search.");
    }
  }

  try {
    const rankedIds = result?.ids[0] || [];
    const distances = result?.distances[0] || [];
    const maxDistance = getSearchMaxDistance();
    const matchingIds = rankedIds.filter((id, index) => {
      const distance = distances[index];
      return typeof distance === "number" && Number.isFinite(distance) && distance <= maxDistance;
    });

    const items = matchingIds.length ? await Item.find({ _id: { $in: matchingIds }, ...activeItems },
      `${PUBLIC_ITEM_FIELDS} textIndexRevision textIndexStatus`).populate(safeUserPopulate()) : [];
    const itemsById = new Map(items.map((item) => [item._id.toString(), item]));
    const rankedItems = matchingIds
      .map((id) => {
        const item = itemsById.get(id);
        if (!item) return null;

        const originalIndex = rankedIds.indexOf(id);
        const itemData = currentVectorItem(item, "text", result.metadatas?.[0]?.[originalIndex]);
        return itemData && { ...itemData, distance: distances[originalIndex] };
      })
      .filter(Boolean);

    // Bounded lexical fallback complements semantic results without another AI call.
    const candidates = await Item.find(activeItems).sort(newestFirst).limit(200)
      .select("_id title description location stateId state cityId city area category type status imageUrl createdAt").lean();
    return res.status(200).json({
      success: true, items: mergeTextMatches(query, candidates, rankedItems, limit),
      ...(!result && { degraded: useAI, searchMode: "lexical" }),
    });
  } catch {
    console.error("Text search database lookup failed.");
    return res.status(503).json({
      success: false,
      message: "Text search is temporarily unavailable. Please try again.",
    });
  }
}

function getImageSearchConfig() {
  const configuredDefault = Number.parseInt(process.env.IMAGE_SEARCH_DEFAULT_LIMIT, 10);
  const configuredMaximum = Number.parseInt(process.env.IMAGE_SEARCH_MAX_LIMIT, 10);
  const defaultLimit = Number.isInteger(configuredDefault) && configuredDefault > 0
    ? configuredDefault
    : DEFAULT_IMAGE_SEARCH_LIMIT;
  const maximum = Number.isInteger(configuredMaximum) && configuredMaximum > 0
    ? configuredMaximum
    : MAX_IMAGE_SEARCH_LIMIT;
  const configuredDistance = Number.parseFloat(process.env.IMAGE_SEARCH_MAX_DISTANCE);
  const maxDistance = Number.isFinite(configuredDistance) && configuredDistance >= 0
    ? configuredDistance
    : DEFAULT_IMAGE_SEARCH_MAX_DISTANCE;

  return {
    defaultLimit: Math.min(defaultLimit, maximum),
    maximum,
    maxDistance,
  };
}

function userIdString(value) {
  if (!value) return "";
  if (value._id) return value._id.toString();
  return value.toString();
}

async function searchItemsByImage(req, res) {
  if (!req.file) {
    return res.status(400).json({
      success: false,
      message: "An image file is required.",
    });
  }

  if (!ALLOWED_IMAGE_MIME_TYPES.includes(req.file.mimetype)) {
    return res.status(400).json({
      success: false,
      message: "Only JPEG and PNG images are supported for image search.",
    });
  }

  const { defaultLimit, maximum, maxDistance } = getImageSearchConfig();
  const rawLimit = req.query.limit;
  const limit = rawLimit === undefined ? defaultLimit : Number(rawLimit);

  if (!Number.isInteger(limit) || limit < 1 || limit > maximum) {
    return res.status(400).json({
      success: false,
      message: `limit must be an integer between 1 and ${maximum}.`,
    });
  }

  const selected = parseLocationSelection(req.query);
  if (selected.error) return res.status(400).json({ success: false, message: selected.error });
  if (!allowGemini()) {
    return res.status(503).json({
      success: false, message: "Photo matching is disabled. Search by description or browse report photos.",
    });
  }
  if (!confirmed(req.body?.aiConfirmed) || req.query.category?.trim() === "Documents") {
    return res.status(400).json({
      success: false, message: "Use an object-only photo without personal details, or search by description.",
    });
  }
  const scope = selected.fields;
  if (req.query.category?.trim()) scope.category = req.query.category.trim();

  const signal = searchSignal(res);
  try {
    const queryEmbedding = await generateImageEmbedding(req.file.buffer, req.file.mimetype, signal);
    if (!Array.isArray(queryEmbedding) || queryEmbedding.length !== EMBEDDING_DIMENSION
      || !queryEmbedding.every(Number.isFinite)) {
      throw new Error("Image search embedding has an invalid dimension.");
    }

    const window = candidateWindow(limit);
    const result = await queryVectors(queryEmbedding, getExistingImageCollection, scope, window, signal);
    const rankedIds = result.ids?.[0] || [];
    const distances = result.distances?.[0] || [];
    const matching = rankedIds.slice(0, window)
      .map((id, index) => ({
        id,
        distance: distances[index],
        metadata: result.metadatas?.[0]?.[index],
      }))
      .filter(({ id, distance }) => mongoose.isObjectIdOrHexString(id) && distance >= 0 && distance <= maxDistance)
      .sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id));

    if (matching.length === 0) {
      return res.status(200).json({ success: true, items: [] });
    }

    const items = await Item.find({
      _id: { $in: [...new Set(matching.map(({ id }) => id))] },
      status: "ACTIVE",
      ...scope,
    }, `${PUBLIC_ITEM_FIELDS} imageIndexRevision imageIndexStatus`).populate(safeUserPopulate());
    const itemsById = new Map(items.map((item) => [item._id.toString(), item]));
    const requesterId = userIdString(req.userId);
    const rankedItems = [];
    for (const { id, distance, metadata } of matching) {
      const item = itemsById.get(id);
      if (!item || userIdString(item.userId) === requesterId) continue;
      const itemData = currentVectorItem(item, "image", metadata);
      if (!itemData) continue;
      rankedItems.push({ ...itemData, distance });
      itemsById.delete(id); // Only deduplicate after the revision check.
      if (rankedItems.length === limit) break;
    }

    return res.status(200).json({ success: true, items: rankedItems });
  } catch {
    if (signal.aborted) return;
    console.warn("Image search unavailable.");
    return res.status(503).json({
      success: false,
      message: "Image search is temporarily unavailable.",
    });
  }
}

module.exports = {
  createItem,
  getMyItems,
  resolveMyItem,
  deleteMyItem,
  getItemById,
  getItemLocationCatalog,
  getItemStats,
  getItems,
  searchItems,
  searchItemsByImage,
};
