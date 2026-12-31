// Offline squared-L2 evaluation. No database client or production collection.
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { validImage, MAX_IMAGE_BYTES } = require("../src/services/imageValidation");
const { EMBEDDING_MODEL, EMBEDDING_DIMENSION, generateImageEmbedding } = require("../src/config/gemini");
const manifest = require("./image-evaluation-manifest.json");

const root = path.join(__dirname, "../image-evaluation-local");
const splits = ["calibration", "held-out"];

function check(ok, message) {
  if (!ok) throw Object.assign(new Error(message), { evaluationError: true });
}

function options(args) {
  const [split = "calibration", ...flags] = args;
  const candidate = flags.find((flag) => /^--threshold=0\.\d+$/.test(flag));
  check(splits.includes(split) && flags.every((flag) => flag === "--embed" || flag === candidate)
    && (!candidate || split === "held-out"), "Use calibration or held-out, optional --embed and held-out --threshold=0.xx.");
  const thresholds = split === "calibration" ? [0.45, 0.50, 0.55, 0.60, 0.65, 0.70, 0.75] : [0.75];
  if (candidate) thresholds.push(Number(candidate.split("=")[1]));
  return { split, embed: flags.includes("--embed"), thresholds };
}

function loadPhoto(file) {
  const stat = fs.lstatSync(file);
  check(stat.isFile() && stat.size <= MAX_IMAGE_BYTES, "Use regular files of at most 5 MB.");
  const bytes = fs.readFileSync(file);
  return { bytes, hash: createHash("sha256").update(bytes).digest("hex") };
}

async function dataset(directory, split) {
  const files = fs.existsSync(directory) ? fs.readdirSync(directory) : [];
  const objects = splits.flatMap((name) => manifest[name]);
  check(objects.length <= 24 && new Set(objects).size === objects.length
    && objects.every((id) => /^[a-z]+-\d+$/.test(id))
    && splits.every((name) => manifest[name].length >= 6 && manifest[name].length <= 12)
    && manifest.views.join() === "reference,angle,close", "Use 6–12 unique objects per split and three views.");
  const seen = new Set();
  const photos = [];
  // Validate both splits before spending quota, including cross-split duplicates.
  for (const id of objects) {
    for (const view of manifest.views) {
      const stem = id + "-" + view;
      const names = files.filter((file) => path.parse(file).name === stem && /\.(jpe?g|png)$/i.test(file));
      check(names.length === 1, "Provide one " + stem + ".jpg or .png in server/image-evaluation-local.");
      const file = path.join(directory, names[0]);
      const mime = /\.png$/i.test(file) ? "image/png" : "image/jpeg";
      const { bytes, hash } = loadPhoto(file);
      check(await validImage(bytes, mime), "Invalid image for " + stem);
      check(!seen.has(hash), "Duplicate photograph at " + stem + ". Capture independent photos.");
      seen.add(hash);
      if (manifest[split].includes(id)) photos.push({ id, view, file, mime, hash });
    }
  }
  return photos;
}

function validVector(values) {
  return Array.isArray(values) && values.length === EMBEDDING_DIMENSION && values.every(Number.isFinite);
}

async function vectors(photos, embed, generate = generateImageEmbedding) {
  const times = [];
  let pending = 0;
  for (const photo of photos) {
    const cache = path.join(path.dirname(photo.file), "cache", EMBEDDING_MODEL + "-" + EMBEDDING_DIMENSION);
    const entry = path.join(cache, photo.hash + ".json");
    if (fs.existsSync(entry)) {
      photo.vector = JSON.parse(fs.readFileSync(entry, "utf8"));
    } else if (embed) {
      const { bytes, hash } = loadPhoto(photo.file);
      check(hash === photo.hash, "Dataset changed. Restart evaluation.");
      fs.mkdirSync(cache, { recursive: true });
      const start = performance.now();
      photo.vector = await generate(bytes, photo.mime);
      times.push(performance.now() - start);
      check(validVector(photo.vector), "Invalid provider response.");
      fs.writeFileSync(entry, JSON.stringify(photo.vector), { flag: "wx", mode: 0o600 });
    } else {
      pending++;
      continue;
    }
    check(validVector(photo.vector), "Invalid cache entry for " + photo.id + "-" + photo.view);
  }
  return { pending, times };
}

function summary(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return { n: sorted.length, min: sorted[0], median: sorted[Math.ceil(sorted.length / 2) - 1],
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1], max: sorted.at(-1) };
}

function evaluate(photos, thresholds) {
  const gallery = photos.filter((photo) => photo.view === "reference");
  const queries = photos.filter((photo) => photo.view !== "reference");
  const positives = [], negatives = [], hard = [], times = [];
  const rankings = queries.map((query) => {
    const start = performance.now();
    const ranked = gallery.map(({ id, vector }) => ({
      id, distance: vector.reduce((sum, x, i) => sum + (x - query.vector[i]) ** 2, 0),
      same: id === query.id, similar: id.split("-")[0] === query.id.split("-")[0],
    })).sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id));
    times.push(performance.now() - start);
    for (const hit of ranked) {
      if (hit.same) positives.push(hit.distance);
      else {
        negatives.push(hit.distance);
        if (hit.similar) hard.push(hit.distance);
      }
    }
    return ranked;
  });
  const n = queries.length;
  const metrics = thresholds.map((threshold) => {
    let first = 0, top3 = 0, top5 = 0, falseAlarms = 0, unrelated = 0;
    for (const ranked of rankings) {
      const eligible = ranked.filter((hit) => hit.distance <= threshold);
      const rank = eligible.findIndex((hit) => hit.same);
      if (rank === 0) first++;
      if (rank >= 0 && rank < 3) top3++;
      if (rank >= 0 && rank < 5) top5++;
      // Negative trial: remove the true identity and search the remaining gallery.
      if (eligible.some((hit) => !hit.same)) falseAlarms++;
      if (eligible.slice(0, 5).some((hit) => !hit.similar)) unrelated++;
    }
    return { threshold, precision1: first / n, precision3: top3 / (3 * n), recall5: top5 / n,
      sameObjectRate: positives.filter((d) => d <= threshold).length / n,
      falsePositiveRate: falseAlarms / n, falseNegativeRate: (n - top5) / n, unrelatedInTop5: unrelated / n };
  });
  return { objects: gallery.length, queries: n, positive: summary(positives), negative: summary(negatives),
    sameCategoryNegative: summary(hard), localRetrievalMs: summary(times), metrics };
}

async function main() {
  const { split, embed, thresholds } = options(process.argv.slice(2));
  const photos = await dataset(root, split);
  if (embed) require("dotenv").config({ quiet: true, path: path.join(__dirname, "../.env") });
  const { pending, times } = await vectors(photos, embed);
  console.log({ split, photos: photos.length, newEmbeddings: times.length, pending, embeddingMs: summary(times) });
  if (pending) return console.log("Cache incomplete. Use --embed only after confirming identity labels and quota.");
  console.log(JSON.stringify(evaluate(photos, thresholds), null, 2));
}

if (require.main === module) main().catch((error) => {
  console.error(error.evaluationError ? error.message : "Evaluation stopped. Check files, cache, Gemini availability and quota.");
  process.exitCode = 1;
});

module.exports = { options, dataset, vectors, evaluate };
