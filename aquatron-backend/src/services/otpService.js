// OTP service for MySQL
const pool = require('../db/mysql');



// Save or update OTP for an email/type
async function saveOtp({ email, otp, type, expiresAt, expires_at }) {
  console.log('otpService.saveOtp:', { email, otp, type, expiresAt, expires_at });
  const expires = expires_at || expiresAt;
  const conn = await pool.getConnection();
  try {
    // Upsert OTP (replace if exists for email+type)
    await conn.query(
      `REPLACE INTO otps (email, otp, type, expires_at) VALUES (?, ?, ?, ?)`,
      [email, otp, type, expires]
    );
    return { success: true };
  } finally {
    conn.release();
  }
}



// Verify OTP for email/type (type is optional)
async function verifyOtp({ email, otp, type }) {
  const conn = await pool.getConnection();
  try {
    // Get current MySQL time and the OTP row for debugging
    const [nowRows] = await conn.query('SELECT NOW() as now');
    const now = nowRows[0].now;
    let otpRows;
    if (type) {
      [otpRows] = await conn.query(
        `SELECT * FROM otps WHERE email = ? AND type = ? AND otp = ?`,
        [email, type, otp]
      );
    } else {
      [otpRows] = await conn.query(
        `SELECT * FROM otps WHERE email = ? AND otp = ?`,
        [email, otp]
      );
    }
    if (otpRows.length === 0) {
      console.log('OTP not found for', { email, type, otp });
      throw new Error('Invalid or expired OTP');
    }
    const otpRow = otpRows[0];
    console.log('Verifying OTP:', { now, expires_at: otpRow.expires_at });
    if (otpRow.expires_at <= now) {
      throw new Error('Invalid or expired OTP');
    }
    // Optionally, delete OTP after successful verification
    await conn.query(`DELETE FROM otps WHERE id = ?`, [otpRow.id]);
    return { success: true };
  } finally {
    conn.release();
  }
}

// Optionally: clean up expired OTPs
async function cleanupOtps() {
  const conn = await pool.getConnection();
  try {
    await conn.query(`DELETE FROM otps WHERE expires_at < NOW()`);
  } finally {
    conn.release();
  }
}

module.exports = {
  saveOtp,
  verifyOtp,
  cleanupOtps,
};
