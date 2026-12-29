// All API inputs here are flat. Nested objects, arrays, repeated parameters,
// unknown keys (including Mongo operators), and unsupported types fail closed.
function validFields(values, allowed) {
  if (values === undefined) return true;
  if (!values || typeof values !== "object" || Array.isArray(values)) return false;
  return Object.entries(values).every(([key, value]) => {
    if (!Object.hasOwn(allowed, key)) return false;
    const rule = allowed[key];
    if (typeof rule === "function") return rule(value);
    return typeof value === "string" && value.length <= rule && !value.includes("\0");
  });
}

function validateRequest({ body = {}, query = {} } = {}) {
  return (req, res, next) => {
    const badRequest = (message) => res.status(400).json({ success: false, message });
    if (Object.values(req.params).some((id) => !/^[a-f0-9]{24}$/i.test(id))) {
      return badRequest("Invalid record ID.");
    }
    if (!validFields(req.query, query)) return badRequest("Invalid or unexpected query parameter.");
    if (!validFields(req.body, body)) return badRequest("Invalid, oversized or unexpected request field.");
    if (req.body === undefined && (Number(req.headers["content-length"]) > 0 || req.headers["transfer-encoding"])) {
      return badRequest("Unsupported request body.");
    }
    return next();
  };
}

module.exports = validateRequest;
