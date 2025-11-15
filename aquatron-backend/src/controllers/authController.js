const userService = require('../services/userService');
const jwt = require('jsonwebtoken');
const { validationResult } = require('express-validator');

exports.register = async (req, res) => {
  let { username, email, password, role } = req.body;
  role = role || 'user'; // Default role
  try {
    await userService.registerUser({ username, email, password, role });
    res.status(201).json({ message: "User registered successfully" });
  } catch (err) {
    res.status(400).json({ message: err.message || "Registration failed" });
  }
};

exports.login = async (req, res) => {
  const { username, email, password } = req.body;
  const loginId = email || username;
  console.log('🔍 Login request:', { loginId, password });
  try {
    const user = await userService.authenticateUser({ loginId, password });
    console.log('🔍 Authenticated user:', user);
    if (user.active === false) {
      console.warn('Login attempt for inactive user:', loginId);
      return res.status(403).json({ message: "User is inactive. Please contact admin." });
    }
    const token = jwt.sign(
      { id: user.id, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: "1d" }
    );
    res.status(200).json({ token, role: user.role });
  } catch (err) {
    console.error('🔍 Login error:', err);
    res.status(401).json({ message: err.message || "Login failed" });
  }
};
