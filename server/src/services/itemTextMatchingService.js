const STOP_WORDS = new Set(["a", "an", "the", "i", "my", "is", "was", "with", "near", "at", "in", "on", "of", "and", "lost", "found", "item"]);

function words(value) {
  return String(value || "").toLowerCase().match(/[a-z0-9]+/g) || [];
}

function oneEditApart(left, right) {
  if (Math.abs(left.length - right.length) > 1) return false;
  let first = 0;
  let second = 0;
  let edits = 0;
  while (first < left.length && second < right.length) {
    if (left[first] === right[second]) { first++; second++; continue; }
    if (++edits > 1) return false;
    if (left.length >= right.length) first++;
    if (right.length >= left.length) second++;
  }
  return edits + (first < left.length || second < right.length ? 1 : 0) <= 1;
}

// Only unambiguous attributes affect order. Missing attributes are neutral.
const COLORS = new Set(["black", "white", "blue", "red", "brown", "green", "yellow", "pink", "purple", "silver", "grey", "orange"]);
const PRODUCTS = new Set(["bag", "wallet", "phone", "bottle", "keys", "watch", "laptop", "umbrella"]);
const ATTRIBUTE_ALIASES = new Map([
  ["gray", "grey"], ["backpack", "bag"], ["handbag", "bag"], ["smartphone", "phone"],
  ["mobile", "phone"], ["fone", "phone"], ["key", "keys"],
]);

function attributes(tokens) {
  const terms = [...new Set(tokens.map((token) => ATTRIBUTE_ALIASES.get(token) || token))];
  return [COLORS, PRODUCTS].map((group) => {
    const matches = terms.filter((term) => group.has(term));
    return matches.length === 1 ? matches[0] : undefined;
  });
}

function queryTokens(query) {
  return words(query).filter((token) => token.length >= 3 && !STOP_WORDS.has(token));
}

// The weakest required token determines the match class. More words must
// not turn a partial spelling correction into an exact match.
function lexicalScore(tokens, title, all) {
  if (!tokens.length) return 0;
  const corroborated = tokens.some((token) => all.includes(token));
  let score = 4;
  for (const token of tokens) {
    if (title.includes(token)) continue;
    if (all.includes(token)) { score = Math.min(score, 3); continue; }
    // A dropped double letter is stronger evidence than a general edit.
    if ((token === "fone" && all.includes("phone"))
      || (token.length >= 4 && all.some((word) => word.length === token.length + 1
        && word.replace(/([a-z])\1/g, "$1") === token))) {
      score = Math.min(score, 2);
      continue;
    }
    // A substitution alone can turn one real word into a different one.
    if (token.length < 4 || !all.some((word) => word.length >= 4
      && (corroborated || token.length !== word.length) && oneEditApart(token, word))) return 0;
    score = 1;
  }
  return score;
}

function textMatchScore(query, item) {
  const title = words(item.title);
  return lexicalScore(queryTokens(query), title, [...title, ...words(item.description), ...words(item.location)]);
}

function mergeTextMatches(query, candidates, semantic, limit) {
  const tokens = queryTokens(query);
  const requested = attributes(tokens);
  const unique = new Map();
  // Prefer the validated semantic copy, including its real distance.
  for (const item of [...semantic, ...candidates]) {
    const id = String(item._id);
    if (item.status === "ACTIVE" && !unique.has(id)) unique.set(id, item);
  }

  const ranked = [];
  for (const item of unique.values()) {
    const title = words(item.title);
    const content = [...title, ...words(item.description)];
    const score = lexicalScore(tokens, title, [...content, ...words(item.location)]);
    const hasVector = Number.isFinite(item.distance);
    if (!score && !hasVector) continue;

    const reported = attributes(content);
    const conflict = requested.some((term, i) => term && reported[i] && term !== reported[i]);
    // Title, literal text, strong correction, nearest vectors, weak fuzzy alone.
    const tier = score >= 2 ? score : hasVector ? 1 : 0;
    ranked.push({ item, conflict, tier, distance: hasVector ? item.distance : Infinity });
  }
  // Resolve equal vector distances by ID. Stable sort keeps MongoDB's
  // newest-first order for lexical ties (including during an outage).
  return ranked.sort((a, b) => Number(a.conflict) - Number(b.conflict)
    || b.tier - a.tier
    || (a.distance !== b.distance ? a.distance - b.distance : 0)
    || (Number.isFinite(a.distance) ? String(a.item._id).localeCompare(String(b.item._id)) : 0))
    .slice(0, limit).map(({ item }) => item);
}

module.exports = { textMatchScore, mergeTextMatches };
