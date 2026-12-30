const mongoose = require("mongoose");

async function connectDatabase() {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI must be configured.");
  await mongoose.connect(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: 8000,
    connectTimeoutMS: 8000,
    socketTimeoutMS: 20000,
    waitQueueTimeoutMS: 8000,
  });
  console.log("MongoDB connected.");
}

module.exports = connectDatabase;
