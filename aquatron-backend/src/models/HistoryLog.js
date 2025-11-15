
// Mongoose model commented out for SQL migration
// const mongoose = require('mongoose');
// const testLogSchema = new mongoose.Schema({ ... });
// module.exports = mongoose.model('TestLog', testLogSchema);

// MySQL version: Export SQL helpers (example)
const pool = require('../db/mysql');

const TestLog = {
  async getRecentHeartbeatDeviceIds(since) {
    // since: JS Date object or ISO string
    // Returns array of deviceIds with a heartbeat or feedback after 'since'
    const [rows] = await pool.query(
      `SELECT DISTINCT device_id FROM history_logs WHERE (action = ? OR action = ?) AND device_id IS NOT NULL AND timestamp >= ?`,
      ['Device Heartbeat', 'Device Feedback', since]
    );
    return rows.map(r => r.device_id);
  },
  async create({ deviceId, userId, action, command, parameters, elements, settings, transportMode, deviceResponse, timestamp, elementCount, totalQuantity, debug }) {
    // If timestamp is not provided, use current date/time
    const ts = timestamp || new Date();
    const [result] = await pool.query(
      'INSERT INTO history_logs (device_id, user_id, action, command, parameters, elements, settings, transport_mode, device_response, timestamp, element_count, total_quantity, debug) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [deviceId, userId, action, command, JSON.stringify(parameters), JSON.stringify(elements), JSON.stringify(settings), transportMode, JSON.stringify(deviceResponse), ts, elementCount, totalQuantity, debug]
    );
    return result.insertId;
  },
  async findByDeviceId(deviceId) {
  const [rows] = await pool.query('SELECT * FROM history_logs WHERE device_id = ?', [deviceId]);
    // Normalize keys back to camelCase for code expecting them (optional)
    return rows.map(r => ({
      ...r,
      deviceId: r.device_id,
      userId: r.user_id,
      deviceResponse: r.device_response ? (typeof r.device_response === 'string' ? JSON.parse(r.device_response) : r.device_response) : null,
      elements: r.elements ? (typeof r.elements === 'string' ? JSON.parse(r.elements) : r.elements) : null,
      settings: r.settings ? (typeof r.settings === 'string' ? JSON.parse(r.settings) : r.settings) : null,
      elementCount: r.element_count,
      totalQuantity: r.total_quantity,
      transportMode: r.transport_mode,
    }));
  },
  // Add more methods as needed
};

module.exports = TestLog;
