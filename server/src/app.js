const express = require("express");
const cors = require("cors");
const { allowedOrigins } = require("./config/security");
const { configureTrustProxy } = require("./middleware/rateLimit");

function createApp() {
  const app = express();
  configureTrustProxy(app);
  app.disable("x-powered-by");

  const origins = allowedOrigins();
  app.use((req, res, next) => {
    res.set({
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
      "Cache-Control": "no-store",
    });
    if (process.env.NODE_ENV === "production" && req.secure) {
      res.set("Strict-Transport-Security", "max-age=31536000");
    }
    res.vary("Origin");
    if (req.headers.origin !== undefined && !origins.includes(req.headers.origin)) {
      return res.status(403).json({ success: false, message: "Origin is not allowed." });
    }
    return next();
  });
  app.use(cors({
    origin: origins,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Authorization", "Content-Type"],
    exposedHeaders: ["Retry-After", "RateLimit", "RateLimit-Policy"],
  }));
  app.use(express.json({ limit: "32kb", inflate: false }));

  app.get("/api/health", (req, res) => res.json({ success: true, message: "Server is running" }));
  app.use("/api/auth", require("./routes/authRoutes"));
  app.use("/api/items", require("./routes/itemRoutes"));
  app.use("/api/claims", require("./routes/claimRoutes"));

  app.use((req, res) => res.status(404).json({ success: false, message: "Endpoint not found." }));
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.status === 413) return res.status(413).json({ success: false, message: "Request body too large." });
    if (error.status === 400 || error.status === 415) {
      return res.status(400).json({ success: false, message: "Invalid request body or encoding." });
    }
    console.error("Unexpected API request failure.");
    return res.status(500).json({ success: false, message: "Unable to process the request." });
  });
  return app;
}

module.exports = createApp;
