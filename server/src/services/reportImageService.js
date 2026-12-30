const Item = require("../models/Item");
const { cloudinary } = require("../config/cloudinary");

function uploadImage(buffer) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { resource_type: "image", folder: "lost-and-found", allowed_formats: ["jpg", "jpeg", "png"], overwrite: false, timeout: 20000 },
      (error, result) => {
        if (error || !result?.secure_url) return reject(error || new Error("Image upload failed."));
        resolve({ imageUrl: result.secure_url, imagePublicId: result.public_id });
      },
    );
    stream.on?.("error", reject);
    stream.end(buffer);
  });
}

// Older reports only stored secure_url. Never guess IDs for transformed,
// external, or unfamiliar URLs and never accept a public ID from the client.
function reportPublicId(imageUrl) {
  const url = new URL(imageUrl);
  if (url.origin !== "https://res.cloudinary.com" || url.username || url.password || url.search || url.hash) return null;
  const match = url.pathname.match(/^\/([^/]+)\/image\/upload\/(?:v\d+\/)?(lost-and-found\/[\w-]+)\.(?:jpe?g|png)$/i);
  return match && match[1] === cloudinary.config().cloud_name ? match[2] : null;
}

async function discardUnusedImage({ imageUrl, imagePublicId }) {
  const publicId = reportPublicId(imageUrl);
  if (!publicId || (imagePublicId && imagePublicId !== publicId)) {
    return false;
  }
  // Legacy URLs can reference the same public ID with another version,
  // transformation or extension. The ID above has a restricted alphabet.
  const alias = new RegExp(`/${publicId}(?:[.?#]|$)`);
  if (await Item.exists({ $or: [{ imageUrl }, { imagePublicId: publicId }, { imageUrl: alias }] })) return true;
  const result = await cloudinary.uploader.destroy(publicId, { resource_type: "image", invalidate: true, timeout: 10000 });
  if (!["ok", "not found"].includes(result?.result)) throw new Error("Cleanup failed.");
  return true;
}

module.exports = { uploadImage, discardUnusedImage };
