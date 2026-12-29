const jwt = require("jsonwebtoken");
const { getJwtConfiguration } = require("../config/security");

function authenticate(req, res, next) {
  const match = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization || "");
  if (!match) return res.status(401).json({ success: false, message: "Authentication token is required." });

  let config;
  try {
    config = getJwtConfiguration();
  } catch {
    return res.status(500).json({ success: false, message: "Authentication is temporarily unavailable." });
  }

  try {
    const decoded = jwt.verify(match[1], config.secret, { algorithms: [config.algorithm], maxAge: config.expiresIn });
    if (typeof decoded.userId !== "string" || !/^[a-f0-9]{24}$/i.test(decoded.userId)
      || !Number.isSafeInteger(decoded.exp)) {
      return res.status(401).json({ success: false, message: "Invalid authentication token." });
    }
    req.userId = decoded.userId.toLowerCase();
  } catch (error) {
    const message = error.name === "TokenExpiredError" ? "Authentication token has expired." : "Invalid authentication token.";
    return res.status(401).json({ success: false, message });
  }
  return next();
}

module.exports = authenticate;
