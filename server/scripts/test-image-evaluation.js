const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const sharp = require("sharp");
const { options, dataset, vectors, evaluate } = require("./evaluate-image-search");
const manifest = require("./image-evaluation-manifest.json");

test("calibration and held-out workloads have separate identities and are offline by default", () => {
  assert.equal(options([]).embed, false);
  assert.ok(options([]).thresholds.includes(0.75));
  assert.deepEqual(options(["held-out", "--threshold=0.58"]).thresholds, [0.75, 0.58]);
  assert.throws(() => options(["held-out", "--embedd"]));
  assert.ok(manifest.calibration.every((id) => !manifest["held-out"].includes(id)));
});

test("duplicate bytes fail before embedding and successful entries survive interruptions", async (t) => {
  // Generated color tiles exercise file and cache handling only. No accuracy claims.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "image-eval-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let i = 0;
  for (const id of [...manifest.calibration, ...manifest["held-out"]]) {
    for (const view of manifest.views) {
      const tile = sharp({ create: { width: 2, height: 2, channels: 3, background: { r: ++i, g: 0, b: 0 } } });
      await tile.png().toFile(path.join(dir, id + "-" + view + ".png"));
    }
  }
  const photos = await dataset(dir, "calibration");
  assert.equal(photos.length, manifest.calibration.length * 3);
  const noCall = () => assert.fail("unexpected request");
  assert.equal((await vectors(photos, false, noCall)).pending, photos.length);
  assert.equal(fs.existsSync(path.join(dir, "cache")), false);
  let calls = 0;
  const embed = async () => {
    if (++calls === 2) throw new Error("quota");
    return Array(3072).fill(0);
  };
  await assert.rejects(vectors(photos, true, embed), /quota/);
  assert.equal((await vectors(photos, true, embed)).times.length, photos.length - 1);
  const again = await dataset(dir, "calibration");
  assert.equal((await vectors(again, true, noCall)).times.length, 0);
  assert.equal((await vectors(again, false, noCall)).pending, 0);
  const other = await dataset(dir, "held-out");
  assert.equal((await vectors(other, false, noCall)).pending, other.length);
  fs.copyFileSync(photos[0].file, other[0].file);
  await assert.rejects(dataset(dir, "calibration"), /Duplicate/);
});

test("squared L2, inclusive cutoff and absent-object negatives use separate denominators", () => {
  // Small arithmetic fixture, not real-world relevance evidence.
  const result = evaluate([
    { id: "a-01", view: "reference", vector: [0, 0, 0] },
    { id: "a-02", view: "reference", vector: [1, 1, 1] },
    { id: "b-01", view: "reference", vector: [2, 2, 2] },
    { id: "a-01", view: "angle", vector: [0.5, 0.5, 0.5] },
  ], [0.75, 0.74]);
  assert.equal(result.positive.median, 0.75);
  assert.equal(result.negative.n, 2);
  assert.equal(result.sameCategoryNegative.n, 1);
  assert.deepEqual(result.metrics[0], {
    threshold: 0.75, precision1: 1, precision3: 1 / 3, recall5: 1, sameObjectRate: 1,
    falsePositiveRate: 1, falseNegativeRate: 0, unrelatedInTop5: 0,
  });
  assert.equal(result.metrics[1].falsePositiveRate, 0);
  assert.equal(result.metrics[1].falseNegativeRate, 1);
});
