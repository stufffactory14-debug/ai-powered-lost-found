const express = require("express");
const { login, signup } = require("../controllers/authController");
const { endpointLimit } = require("../middleware/rateLimit");

const router = express.Router();

router.post("/signup", endpointLimit("SIGNUP", 60, 10), signup);
router.post("/login", endpointLimit("LOGIN", 15, 20), login);

module.exports = router;
