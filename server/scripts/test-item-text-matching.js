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
assert.equal(textMatchScore("battle", items[0]), 0);
assert.equal(textMatchScore("my lost battle", items[0]), 0);
assert.equal(textMatchScore("coast", item("food", "Toast")), 0);
assert.ok(textMatchScore("silver bottke", item("typo", "Silver Bottle")) > 0);
assert.equal(textMatchScore("bottke", items[0]), 0);

const vector = (id, title, distance) => ({ ...item(id, title), distance });
const ids = (query, candidates, vectors, limit = 5) =>
  mergeTextMatches(query, candidates, vectors, limit).map((entry) => entry._id);
const literal = { ...item("desc", "Insulated flask"), description: "Blue water bottle" };
const strong = vector("strong", "Drinking flask", 0.15);
const weak = vector("weak", "Mystery object", 0.72);
const typo = item("typo", "Blue Bottles");
assert.deepEqual(ids("bottle", [typo, literal, items[0]], [weak, strong]),
  ["b", "desc", "strong", "weak", "typo"]);
assert.deepEqual(ids("fone", [items[2]], [weak]), ["p", "weak"]);
assert.deepEqual(ids("botle", items, [weak]), ["b", "weak"]);
assert.deepEqual(ids("botte", items, [strong]), ["strong", "b"]);
assert.deepEqual(ids("botte", items, [strong], 1), ["strong"]);
assert.deepEqual(ids("bottle", items, [semantic[0], semantic[0]]), ["b"]);
assert.deepEqual(ids("unrelated", [], [vector("z", "Unknown", 0.2), vector("a", "Unknown", 0.2)]), ["a", "z"]);

const red = vector("red", "Red school bag", 0.2);
const neutral = vector("neutral", "School backpack", 0.4);
const multi = vector("multi", "Red and white bag", 0.3);
const wallet = vector("wallet", "Blue wallet", 0.1);
assert.deepEqual(ids("blue school bag", [], [wallet, red, multi, neutral]), ["multi", "neutral", "wallet", "red"]);
assert.deepEqual(ids("blue or red bag", [], [red, neutral]), ["red", "neutral"]);
assert.deepEqual(ids("bag with wallet inside", [], [wallet, neutral]), ["wallet", "neutral"]);
assert.deepEqual(ids("blue school bag", [], [red]), ["red"], "conflicts demote without hard filtering");
assert.deepEqual(ids("blue school bag", [], [red, neutral], 1), ["neutral"]);
assert.deepEqual(ids("blue school bag", [], [{ ...red, description: "Blue straps" }, neutral]), ["red", "neutral"]);
assert.deepEqual(ids("bag", [], [wallet, neutral]), ["neutral", "wallet"]);
console.log("Exact, typo, phonetic alias, natural-language merge, deduplication and inactive exclusion passed.");
