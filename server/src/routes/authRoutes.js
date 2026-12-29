const express = require("express");
const { login, signup } = require("../controllers/authController");
const { endpointLimit } = require("../middleware/rateLimit");
const validate = require("../middleware/validateRequest");

const router = express.Router();
const credentials = { email: 260, password: 256 };

router.post("/signup", endpointLimit("SIGNUP", 60, 10), validate({ body: { ...credentials, name: 100, phone: 25 } }), signup);
router.post("/login", endpointLimit("LOGIN", 15, 20), validate({ body: credentials }), login);

module.exports = router;
