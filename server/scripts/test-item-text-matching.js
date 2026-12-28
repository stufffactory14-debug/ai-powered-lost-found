const assert = require("node:assert/strict");
const { textMatchScore, mergeTextMatches } = require("../src/services/itemTextMatchingService");
const item = (id, title, status = "ACTIVE") => ({ _id: id, title, description: "", status });
const items = [item("b", "Blue Water Bottle"), item("w", "Black Wallet"), item("p", "Black Phone")];
for (const [query, id] of [["bottle", "b"], ["botle", "b"], ["walet", "w"], ["fone", "p"]]) {
  assert.deepEqual(mergeTextMatches(query, items, [], 5).map((value) => value._id), [id]);
}
assert.equal(textMatchScore("qzxv-unrelated", items[0]), 0);
assert.deepEqual(mergeTextMatches("qzxv-unrelated", items, [], 5), []);
const semantic = [{ ...items[0], distance: 0.2 }];
assert.deepEqual(mergeTextMatches("something to drink from", items, semantic, 5), semantic);
assert.equal(mergeTextMatches("bottle", items, semantic, 5).length, 1);
assert.equal(mergeTextMatches("bottle", items, semantic, 5)[0].distance, 0.2);
assert.equal(mergeTextMatches("bottle", [
  item("resolved", "Bottle", "RESOLVED"), item("handover", "Bottle", "HANDOVER_PENDING"),
], [], 5).length, 0);
assert.ok(textMatchScore("bottle", items[0]) > textMatchScore("botle", items[0]));
console.log("Exact, typo, phonetic alias, natural-language merge, deduplication and inactive exclusion passed.");
