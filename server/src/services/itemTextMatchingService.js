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

function textMatchScore(query, item) {
  const tokens = words(query).filter((token) => token.length >= 3 && !STOP_WORDS.has(token));
  if (!tokens.length) return 0;
  const title = words(item.title);
  const all = [...title, ...words(item.description), ...words(item.location)];
  let score = 0;
  for (const token of tokens) {
    if (title.includes(token)) { score += 4; continue; }
    if (all.includes(token)) { score += 3; continue; }
    // A small explicit spelling alias covers a common phonetic spelling.
    const corrected = token === "fone" ? "phone" : token;
    if (all.includes(corrected)) { score += 2; continue; }
    if (token.length >= 4 && all.some((word) => word.length >= 4 && oneEditApart(token, word))) {
      score += 1;
      continue;
    }
    return 0;
  }
  return score;
}

function mergeTextMatches(query, candidates, semantic, limit) {
  const lexical = candidates.filter((item) => item.status === "ACTIVE")
    .map((item) => ({ item, score: textMatchScore(query, item) }))
    .filter(({ score }) => score > 0)
    .sort((left, right) => right.score - left.score);
  const result = new Map();
  const semanticById = new Map(semantic.map((item) => [String(item._id), item]));
  for (const { item } of lexical) {
    result.set(String(item._id), semanticById.get(String(item._id)) || item);
  }
  for (const item of semantic) {
    if (item.status === "ACTIVE" && !result.has(String(item._id))) result.set(String(item._id), item);
  }
  return [...result.values()].slice(0, limit);
}

module.exports = { textMatchScore, mergeTextMatches };
