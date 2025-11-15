


// Mongoose model commented out for SQL migration
// const mongoose = require('mongoose');
// const RegisteredDeviceSchema = new mongoose.Schema({
//   deviceId: { type: String, required: true, unique: true },
//   customName: { type: String, required: true },
//   latitude: { type: Number, required: false },
//   longitude: { type: Number, required: false },
//   createdAt: { type: Date, default: Date.now }
// });
// module.exports = mongoose.model('RegisteredDevice', RegisteredDeviceSchema);

// MySQL version: Export SQL helpers (example)
const pool = require('../db/mysql');

const RegisteredDevice = {
  // Normalize DB row to JS-friendly shape
  _mapRow(row) {
    if (!row) return null;
    return {
      id: row.id,
      deviceId: row.device_id,
      customName: row.custom_name,
      latitude: row.latitude,
      longitude: row.longitude,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  },
  async findByDeviceId(deviceId) {
    const [rows] = await pool.query('SELECT * FROM registered_devices WHERE device_id = ?', [deviceId]);
    return this._mapRow(rows[0]);
  },
  async getAll() {
    const [rows] = await pool.query('SELECT * FROM registered_devices');
    return rows.map(r => this._mapRow(r));
  },
  async updateById(id, update) {
    // Map JS keys to DB columns if necessary
    const keyMap = { deviceId: 'device_id', customName: 'custom_name', latitude: 'latitude', longitude: 'longitude' };
    const fields = Object.keys(update).map(k => keyMap[k] || k);
    const values = Object.values(update);
    if (fields.length === 0) return null;
    const setClause = fields.map(f => `${f} = ?`).join(', ');
    await pool.query(`UPDATE registered_devices SET ${setClause}, updated_at = NOW() WHERE id = ?`, [...values, id]);
    const [rows] = await pool.query('SELECT * FROM registered_devices WHERE id = ?', [id]);
    return this._mapRow(rows[0]);
  },
  async deleteById(id) {
    const [result] = await pool.query('DELETE FROM registered_devices WHERE id = ?', [id]);
    return result.affectedRows > 0;
  },
  async create({ deviceId, customName, latitude, longitude }) {
    // Upsert by device_id so repeated registrations don't violate FK or unique constraints
    const sql = `INSERT INTO registered_devices (device_id, custom_name, latitude, longitude, created_at)
                 VALUES (?, ?, ?, ?, NOW())
                 ON DUPLICATE KEY UPDATE custom_name = VALUES(custom_name), latitude = VALUES(latitude), longitude = VALUES(longitude), updated_at = NOW()`;
    const [result] = await pool.query(sql, [deviceId, customName || null, latitude || null, longitude || null]);
    // If insert created a new row, result.insertId contains the id. Otherwise we can query by device_id
    const [rows] = await pool.query('SELECT * FROM registered_devices WHERE device_id = ?', [deviceId]);
    return this._mapRow(rows[0]);
  },
};

module.exports = RegisteredDevice;
