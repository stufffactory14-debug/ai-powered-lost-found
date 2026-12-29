const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 50;
const newestFirst = { createdAt: -1, _id: -1 };

function parseItemPage({ pageSize, cursor }) {
  if (pageSize !== undefined && (typeof pageSize !== "string" || !/^\d{1,2}$/.test(pageSize))) {
    return { error: `pageSize must be an integer between 1 and ${MAX_PAGE_SIZE}.` };
  }
  const size = pageSize === undefined ? DEFAULT_PAGE_SIZE : Number(pageSize);
  if (size < 1 || size > MAX_PAGE_SIZE) {
    return { error: `pageSize must be an integer between 1 and ${MAX_PAGE_SIZE}.` };
  }
  if (cursor === undefined) return { size };
  if (typeof cursor !== "string" || !/^[A-Za-z0-9_-]{66}$/.test(cursor)) {
    return { error: "Invalid pagination cursor." };
  }

  const [timestamp, id] = Buffer.from(cursor, "base64url").toString("utf8").split("|");
  const date = new Date(timestamp);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(timestamp)
    || !Number.isFinite(date.getTime()) || date.toISOString() !== timestamp || !/^[0-9a-f]{24}$/.test(id)
    || encodeItemCursor({ createdAt: date, _id: id }) !== cursor) {
    return { error: "Invalid pagination cursor." };
  }
  return {
    size,
    before: { $or: [{ createdAt: { $lt: date } }, { createdAt: date, _id: { $lt: id } }] },
  };
}

function encodeItemCursor({ createdAt, _id }) {
  return Buffer.from(`${new Date(createdAt).toISOString()}|${_id}`).toString("base64url");
}

module.exports = { newestFirst, parseItemPage, encodeItemCursor, MAX_PAGE_SIZE };
