const { isIP } = require("node:net");
const { rateLimit } = require("express-rate-limit");

function configureTrustProxy(app) {
  const configured = process.env.TRUSTED_PROXY_ADDRESSES?.trim();
  if (!configured) return;

  const proxies = configured.split(",").map((value) => value.trim());
  for (const proxy of proxies) {
    const [address, prefix, ...extra] = proxy.split("/");
    const family = isIP(address);
    const maxPrefix = family === 4 ? 32 : 128;
    if (!family || address === "0.0.0.0" || address === "::" || extra.length || (prefix !== undefined && (
      !/^\d+$/.test(prefix) || Number(prefix) < 1 || Number(prefix) > maxPrefix
    ))) {
      throw Object.assign(new Error("TRUSTED_PROXY_ADDRESSES must contain only trusted IP addresses or CIDR ranges."), { configKey: "TRUSTED_PROXY_ADDRESSES" });
    }
  }

  app.set("trust proxy", proxies);
}

function endpointLimit(name, windowMinutes, defaultLimit, perUser = false) {
  const variable = `RATE_LIMIT_${name}_MAX`;
  const configured = process.env[variable];
  const limit = configured === undefined ? defaultLimit : Number(configured);
  if (!Number.isSafeInteger(limit) || limit < 1) {
    throw Object.assign(new Error(`${variable} must be a positive integer.`), { configKey: variable });
  }

  return rateLimit({
    windowMs: windowMinutes * 60_000,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    // Express ignores forwarding headers unless a specific proxy is trusted above.
    validate: { xForwardedForHeader: false },
    ...(perUser && { keyGenerator: (req) => String(req.userId) }),
    message: { success: false, message: "Too many requests. Please try again later." },
  });
}

module.exports = { configureTrustProxy, endpointLimit };
