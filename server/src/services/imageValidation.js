const sharp = require("sharp");

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_PIXELS = 25_000_000;
const signatures = {
  "image/jpeg": [Buffer.from("ffd8ff", "hex"), Buffer.from("ffd9", "hex")],
  "image/png": [Buffer.from("89504e470d0a1a0a", "hex"), Buffer.from("0000000049454e44ae426082", "hex")],
};
const ALLOWED_IMAGE_MIME_TYPES = Object.keys(signatures);

async function validImage(buffer, mimeType) {
  if (!Buffer.isBuffer(buffer) || buffer.length > MAX_IMAGE_BYTES || !ALLOWED_IMAGE_MIME_TYPES.includes(mimeType)) return false;
  const [start, end] = signatures[mimeType];
  if (!buffer.subarray(0, start.length).equals(start) || !buffer.subarray(-end.length).equals(end)) return false;

  try {
    // Force decoding instead of trusting headers alone. Discard the tiny
    // output and retain the original bytes for Cloudinary and Gemini.
    await sharp(buffer, { failOn: "warning", limitInputPixels: MAX_PIXELS })
      .resize(1, 1, { fit: "fill" }).raw().toBuffer();
    return true;
  } catch {
    return false;
  }
}

module.exports = { ALLOWED_IMAGE_MIME_TYPES, MAX_IMAGE_BYTES, validImage };
