require("dotenv").config({ quiet: true });

const connectDatabase = require("./config/db");
const { validateEnvironment } = require("./config/security");

async function startServer() {
  try {
    validateEnvironment();
    const app = require("./app")();
    await connectDatabase();
    const port = Number(process.env.PORT) || 5000;
    const server = app.listen(port, () => console.log(`Server is running on port ${port}`));
    server.on("error", () => {
      console.error("Server could not start listening. Check PORT and availability.");
      process.exit(1);
    });
  } catch (error) {
    console.error(error.configKey ? `Missing or invalid configuration: ${error.configKey}.`
      : "Startup failed. Check server configuration and MongoDB connectivity.");
    process.exit(1);
  }
}

startServer();
