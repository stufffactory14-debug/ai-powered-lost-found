const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { getJwtConfiguration } = require("../config/security");

const COST = 12;
const duplicate = "An account with this email already exists.";

function session(user, { secret, expiresIn, algorithm }) {
  return {
    success: true,
    user: {
      id: user._id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    },
    token: jwt.sign({ userId: String(user._id) }, secret, { expiresIn, algorithm }),
  };
}

function validEmail(email) {
  if (email.length > 254 || /[\s\x00-\x1f\x7f]/.test(email)) return false;
  const parts = email.split("@");
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{}|~-]{1,64}$/i.test(local)
    || local.startsWith(".") || local.endsWith(".") || local.includes("..")) return false;
  const labels = domain.split(".");
  return labels.length >= 2 && labels.every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label));
}

function credentials({ email, password }, registering) {
  if (typeof email !== "string" || !validEmail(email.trim())) return { error: "Enter a valid email address." };
  if (typeof password !== "string" || !password.trim() || password.includes("\0")) return { error: "Enter a valid password." };
  // Count UTF-8 bytes for bcrypt, but count characters for the signup minimum.
  if (bcrypt.truncates(password)) return { error: "Password must fit within 72 UTF-8 bytes." };
  if (registering && [...password].length < 12) return { error: "Use at least 12 characters for your password." };
  return { email: email.trim().toLowerCase(), password };
}

async function signup(req, res) {
  const { name, phone } = req.body || {};
  const { email, password, error } = credentials(req.body || {}, true);
  if (error) return res.status(400).json({ success: false, message: error });
  if (typeof name !== "string" || !name.trim() || name.length > 100 || /[\x00-\x1f\x7f]/.test(name)) {
    return res.status(400).json({ success: false, message: "Enter a name of up to 100 characters." });
  }
  if (typeof phone !== "string" || !/^\+?[0-9() .-]{7,24}$/.test(phone.trim())
    || !/^\d{7,15}$/.test(phone.replace(/\D/g, ""))) {
    return res.status(400).json({ success: false, message: "Enter a phone number with 7 to 15 digits." });
  }

  try {
    const config = getJwtConfiguration();
    if (await User.findOne({ email })) return res.status(409).json({ success: false, message: duplicate });
    const user = await User.create({
      name: name.trim(), email, phone: phone.trim(), password: await bcrypt.hash(password, COST),
    });
    return res.status(201).json(session(user, config));
  } catch (error) {
    // The unique index also catches simultaneous registrations.
    if (error.code === 11000) return res.status(409).json({ success: false, message: duplicate });
    console.error("Signup failed.");
    return res.status(500).json({ success: false, message: "Unable to create account." });
  }
}

async function login(req, res) {
  const { email, password, error } = credentials(req.body || {}, false);
  if (error) return res.status(400).json({ success: false, message: error });
  try {
    const config = getJwtConfiguration();
    const user = await User.findOne({ email }).select("+password");
    // Keep bcrypt work comparable for unknown addresses.
    if (!user) await bcrypt.hash(password, COST);
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ success: false, message: "Invalid email or password." });
    }
    return res.status(200).json(session(user, config));
  } catch {
    console.error("Login failed.");
    return res.status(500).json({ success: false, message: "Unable to log in." });
  }
}

module.exports = { login, signup };
