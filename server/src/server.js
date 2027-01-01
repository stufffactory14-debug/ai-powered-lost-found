require("dotenv").config({ quiet: true });
if (process.argv.includes("--chroma")) process.env.VECTOR_STORE_PROVIDER = "chroma";
else if (process.argv.includes("--atlas")) process.env.VECTOR_STORE_PROVIDER = "atlas";

const connectDatabase = require("./config/db");
const mongoose = require("mongoose");
const { validateEnvironment } = require("./config/security");

let server;
let stopping = false;

async function shutdown(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  const deadline = setTimeout(() => {
    server?.closeAllConnections();
    process.exit(1);
  }, 30000);
  deadline.unref();
  try {
    if (server?.listening) await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  } catch {
    console.error("Could not close all resources cleanly.");
    process.exitCode = 1;
  }
}

process.once("SIGINT", () => shutdown(0));
process.once("SIGTERM", () => shutdown(0));
process.on("unhandledRejection", () => {
  console.error("Unhandled asynchronous failure. Shutting down.");
  shutdown(1);
});
mongoose.connection.on("error", () => console.error("MongoDB connection error."));
mongoose.connection.on("disconnected", () => {
  if (!stopping) console.warn("MongoDB disconnected.");
});

async function startServer() {
  try {
    validateEnvironment();
    const app = require("./app")();
    await connectDatabase();
    if (stopping) return;
    const port = Number(process.env.PORT) || 5000;
    server = app.listen(port, process.env.NODE_ENV === "production" ? "0.0.0.0" : undefined, () => console.log(`Server is running on port ${port}`));
    server.headersTimeout = 15000;
    server.requestTimeout = 60000;
    server.on("error", () => {
      console.error("Server could not start listening. Check PORT and availability.");
      shutdown(1);
    });
  } catch (error) {
    console.error(error.configKey ? `Missing or invalid configuration: ${error.configKey}.`
      : "Startup failed. Check server configuration and MongoDB connectivity.");
    await shutdown(1);
  }
}

startServer();
