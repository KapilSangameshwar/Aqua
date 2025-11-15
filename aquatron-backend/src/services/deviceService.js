// Device service for MySQL
const pool = require('../db/mysql');

// Register or update a device
async function registerDevice({ deviceId, customName, latitude, longitude }) {
  const conn = await pool.getConnection();
  try {
    await conn.query(
      `REPLACE INTO registered_devices (deviceId, customName, latitude, longitude, createdAt) VALUES (?, ?, ?, ?, NOW())`,
      [deviceId, customName, latitude, longitude]
    );
    return { success: true };
  } finally {
    conn.release();
  }
}

// Get all registered devices
async function getRegisteredDevices() {
  const conn = await pool.getConnection();
  try {
    const [rows] = await conn.query(`SELECT * FROM registered_devices`);
    return rows;
  } finally {
    conn.release();
  }
}

module.exports = {
  registerDevice,
  getRegisteredDevices,
};
