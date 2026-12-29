const multer = require("multer");
const { ALLOWED_IMAGE_MIME_TYPES, MAX_IMAGE_BYTES, validImage } = require("../services/imageValidation");

const parse = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_BYTES, files: 1, fields: 12, parts: 13,
    fieldSize: 20 * 1024, fieldNameSize: 64, fieldNestingDepth: 0,
  },
  fileFilter(req, file, callback) {
    if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.mimetype)) return callback(new Error("Unsupported image type."));
    callback(null, true);
  },
}).single("image");

function readUpload(req, res, next) {
  parse(req, res, (error) => {
    if (!error) return next();
    const message = error.code === "LIMIT_FILE_SIZE"
      ? "Image must be 5 MB or smaller."
      : "Invalid upload. Use one JPEG or PNG and valid form fields.";
    return res.status(400).json({ success: false, message });
  });
}

async function checkImage(req, res, next) {
  if (req.file && !await validImage(req.file.buffer, req.file.mimetype)) {
    delete req.file;
    return res.status(400).json({ success: false, message: "Choose a valid JPEG or PNG of up to 5 MB and 25 megapixels." });
  }
  return next();
}

module.exports = { readUpload, checkImage };
