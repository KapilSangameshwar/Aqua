// User service for MySQL (production-ready)
const pool = require('../db/mysql');
const bcrypt = require('bcrypt');

const SALT_ROUNDS = 10;

// Register a new user
async function registerUser({ username, email, password, role = 'user' }) {
  const conn = await pool.getConnection();
  try {
    // Check if email already exists
    const [rows] = await conn.query('SELECT id FROM users WHERE email = ?', [email]);
    if (rows.length > 0) {
      throw new Error('Email already registered');
    }
    // Hash password
    const hash = await bcrypt.hash(password, SALT_ROUNDS);
    // Insert user
    await conn.query(
      'INSERT INTO users (username, email, password, role) VALUES (?, ?, ?, ?)',
      [username, email, hash, role]
    );
    return { success: true };
  } finally {
    conn.release();
  }
}

// Authenticate user (login)
async function authenticateUser({ loginId, password }) {
  const conn = await pool.getConnection();
  try {
    // Try to find user by email or username
    const [rows] = await conn.query('SELECT * FROM users WHERE email = ? OR username = ?', [loginId, loginId]);
    if (rows.length === 0) {
      throw new Error('User not found');
    }
    const user = rows[0];
    const match = await bcrypt.compare(password, user.password);
    if (!match) {
      throw new Error('Invalid password');
    }
  // Remove password from user object before returning
  delete user.password;
  // Ensure 'active' is boolean (MySQL may return 0/1)
  user.active = Boolean(user.active);
  return user;
  } finally {
    conn.release();
  }
}

module.exports = {
  registerUser,
  authenticateUser,
};
