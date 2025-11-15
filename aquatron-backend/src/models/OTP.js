
// Mongoose model commented out for SQL migration
// const mongoose = require("mongoose");
// const OTPSchema = new mongoose.Schema({
//   email: { type: String, required: true, unique: true },
//   otp: { type: String, required: true },
//   expiresAt: { type: Date, required: true },
// });
// module.exports = mongoose.model("OTP", OTPSchema);

// MySQL version: Export SQL helpers (example)
const pool = require('../db/mysql');

const OTP = {
  async findByEmail(email) {
    const [rows] = await pool.query('SELECT * FROM otps WHERE email = ?', [email]);
    return rows[0];
  },
  async create({ email, otp, expiresAt }) {
    const [result] = await pool.query(
      'INSERT INTO otps (email, otp, expires_at) VALUES (?, ?, ?)',
      [email, otp, expiresAt]
    );
    return result.insertId;
  },
  // Add more methods as needed
};

module.exports = OTP;
