


// Mongoose model commented out for SQL migration
// const mongoose = require('mongoose');
// const DeviceFeedbackSchema = new mongoose.Schema({
//   deviceId: { type: String, required: true },
//   feedback: { type: Object, required: true },
//   receivedAt: { type: Date, default: Date.now }
// });
// module.exports = mongoose.model('DeviceFeedback', DeviceFeedbackSchema);

// MySQL version: Export SQL helpers (example)
const pool = require('../db/mysql');

const DeviceFeedback = {
  async create({ deviceId, feedback, receivedAt }) {
    // Table uses snake_case column names: device_id, feedback, received_at
    const [result] = await pool.query(
      'INSERT INTO device_feedback (device_id, feedback, received_at) VALUES (?, ?, ?)',
      [deviceId, JSON.stringify(feedback), receivedAt]
    );
    return result.insertId;
  },
  async findByDeviceId(deviceId) {
    const [rows] = await pool.query('SELECT * FROM device_feedback WHERE device_id = ?', [deviceId]);
    return rows;
  },
  // Add more methods as needed
};

module.exports = DeviceFeedback;
