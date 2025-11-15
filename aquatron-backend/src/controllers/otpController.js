const otpService = require('../services/otpService');
const userService = require('../services/userService');
const nodemailer = require('nodemailer');

// Util to send OTP via email
const sendEmail = async (email, otp) => {
  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: process.env.EMAIL_USER, // Set in .env
      pass: process.env.EMAIL_PASS, // Set in .env
    },
  });

  const mailOptions = {
    from: process.env.EMAIL_USER,
    to: email,
    subject: 'Your OTP Code',
    text: `Your OTP is: ${otp}`,
  };

  await transporter.sendMail(mailOptions);
};

// Send OTP
exports.sendOTP = async (req, res) => {
  const { email, type } = req.body;
  try {
    const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
  // Format as MySQL DATETIME string
  const expiresAtStr = expiresAt.toISOString().slice(0, 19).replace('T', ' ');
  console.log('Calling saveOtp with:', { email, otp: otpCode, type, expiresAt: expiresAtStr, expires_at: expiresAtStr });
  await otpService.saveOtp({ email, otp: otpCode, type, expiresAt: expiresAtStr, expires_at: expiresAtStr });
    // Try to send email, but don't fail if email config is missing
    try {
      await sendEmail(email, otpCode);
      res.status(200).json({ message: 'OTP sent to email' });
    } catch (emailError) {
      console.warn('Email sending failed, but OTP was saved:', emailError.message);
      if (process.env.NODE_ENV === 'development') {
        res.status(200).json({
          message: 'OTP saved (email not configured)',
          otp: otpCode,
          note: 'This is for development only. Configure EMAIL_USER and EMAIL_PASS for production.'
        });
      } else {
        res.status(500).json({ message: 'Failed to send OTP email' });
      }
    }
  } catch (err) {
    console.error('Send OTP Error (controller):', err);
    res.status(500).json({ message: 'Failed to send OTP' });
  }
};

// Verify OTP
exports.verifyOTP = async (req, res) => {
  const { email, otp, type } = req.body;
  try {
    await otpService.verifyOtp({ email, otp, type });
    res.status(200).json({ message: 'OTP verified successfully' });
  } catch (err) {
    res.status(400).json({ message: err.message || 'OTP verification failed' });
  }
};

// Reset Password
exports.resetPassword = async (req, res) => {
  const { email, otp, currentPassword, newPassword, type } = req.body;
  try {
    // First verify the OTP
    await otpService.verifyOtp({ email, otp, type });
    // Find the user
    const user = await userService.authenticateUser({ email, password: currentPassword });
    if (!user) {
      return res.status(404).json({ message: 'User not found or current password incorrect' });
    }
    // Update password
    const conn = await require('../db/mysql').getConnection();
    const bcrypt = require('bcrypt');
    const hash = await bcrypt.hash(newPassword, 10);
    await conn.query('UPDATE users SET password = ? WHERE email = ?', [hash, email]);
    conn.release();
    // Clean up OTP
    // (OTP is deleted in verifyOtp already)
    res.status(200).json({ message: 'Password reset successfully' });
  } catch (err) {
    console.error('Reset Password Error:', err);
    res.status(500).json({ message: err.message || 'Password reset failed' });
  }
};
