// MySQL helper for history log queries
const pool = require('../db/mysql');

async function getUserHistoryLogs({ userId, action, transport, startDate, endDate, limit }) {
  const conn = await pool.getConnection();
  try {
  let query = "SELECT * FROM history_logs WHERE user_id = ? AND action != 'Device Heartbeat'";
  const params = [userId];
    if (action) {
      query += ' AND action LIKE ?';
      params.push(`%${action}%`);
    }
    if (transport) {
      query += ' AND LOWER(transport_mode) = LOWER(?)';
      params.push(transport);
    }
    if (startDate) {
      query += ' AND timestamp >= ?';
      params.push(startDate);
    }
    if (endDate) {
      query += ' AND timestamp <= ?';
      params.push(endDate);
    }
    query += ' ORDER BY timestamp DESC LIMIT ?';
    params.push(Number(limit) || 100);
    
    console.log('📊 getUserHistoryLogs SQL:', query, 'Params:', params);
    
    const [rows] = await conn.query(query, params);
    
    console.log('📊 Raw rows returned:', rows.length, 'Sample row:', rows[0]);
    
    // Parse deviceResponse and elements from JSON string to object
    for (const row of rows) {
      if (row.device_response && typeof row.device_response === 'string') {
        try { row.device_response = JSON.parse(row.device_response); } catch (e) { row.device_response = null; }
      }
      if (row.elements && typeof row.elements === 'string') {
        try { row.elements = JSON.parse(row.elements); } catch (e) { row.elements = []; }
      }
      // Map snake_case DB fields to camelCase properties expected by frontend
      row.deviceId = row.device_id || null;
      row.transportMode = row.transport_mode || row.transport || null;
      row.deviceResponse = row.device_response || null;
      row.elementCount = row.element_count != null ? row.element_count : (Array.isArray(row.elements) ? row.elements.length : null);
      row.totalQuantity = row.total_quantity != null ? row.total_quantity : row.total_quantity;
      row.userId = row.user_id || null;
    }

    // Enrich userId to full user object (username + role) when possible to make frontend display names
    const userIds = Array.from(new Set(rows.map(r => r.user_id).filter(Boolean)));
    if (userIds.length > 0) {
      try {
        const [userRows] = await conn.query(`SELECT id, username, role FROM users WHERE id IN (${userIds.map(() => '?').join(',')})`, userIds);
        const userMap = new Map(userRows.map(u => [String(u.id), { id: u.id, username: u.username, role: u.role }]));
        for (const row of rows) {
          if (row.user_id && userMap.has(String(row.user_id))) {
            row.user = userMap.get(String(row.user_id));
          } else {
            row.user = null;
          }
        }
      } catch (e) {
        console.warn('Failed to enrich user info for history logs:', e && e.message ? e.message : e);
        for (const row of rows) row.user = null;
      }
    } else {
      for (const row of rows) row.user = null;
    }
  // Filter out Device Heartbeat logs (defensive, in case any slip through)
  return rows.filter(row => row.action !== 'Device Heartbeat');
  } finally {
    conn.release();
  }
}

async function getAllHistoryLogs({ action, transport, userId, startDate, endDate, limit }) {
  const conn = await pool.getConnection();
  try {
  let query = "SELECT * FROM history_logs WHERE action != 'Device Heartbeat'";
    const params = [];
    if (action) {
      query += ' AND action LIKE ?';
      params.push(`%${action}%`);
    }
    if (transport) {
      query += ' AND LOWER(transport_mode) = LOWER(?)';
      params.push(transport);
    }
    if (userId) {
      query += ' AND user_id = ?';
      params.push(userId);
    }
    if (startDate) {
      query += ' AND timestamp >= ?';
      params.push(startDate);
    }
    if (endDate) {
      query += ' AND timestamp <= ?';
      params.push(endDate);
    }
    query += ' ORDER BY timestamp DESC LIMIT ?';
    params.push(Number(limit) || 200);
    
    console.log('📊 getAllHistoryLogs SQL:', query, 'Params:', params);
    
    const [rows] = await conn.query(query, params);
    // Parse deviceResponse from JSON string to object
      for (const row of rows) {
        if (row.device_response && typeof row.device_response === 'string') {
          try { row.device_response = JSON.parse(row.device_response); } catch (e) { row.device_response = null; }
        }
        if (row.elements && typeof row.elements === 'string') {
          try { row.elements = JSON.parse(row.elements); } catch (e) { row.elements = []; }
        }
        // Map snake_case DB fields to camelCase properties expected by frontend
        row.deviceId = row.device_id || null;
        row.transportMode = row.transport_mode || row.transport || null;
        row.deviceResponse = row.device_response || null;
        row.elementCount = row.element_count != null ? row.element_count : (Array.isArray(row.elements) ? row.elements.length : null);
        row.totalQuantity = row.total_quantity != null ? row.total_quantity : row.total_quantity;
        row.userId = row.user_id || null;
      }
      // Enrich user info for all-logs view as well
      const userIds = Array.from(new Set(rows.map(r => r.user_id).filter(Boolean)));
      if (userIds.length > 0) {
        try {
          const [userRows] = await conn.query(`SELECT id, username, role FROM users WHERE id IN (${userIds.map(() => '?').join(',')})`, userIds);
          const userMap = new Map(userRows.map(u => [String(u.id), { id: u.id, username: u.username, role: u.role }]));
          for (const row of rows) {
            if (row.user_id && userMap.has(String(row.user_id))) {
              row.user = userMap.get(String(row.user_id));
            } else {
              row.user = null;
            }
          }
        } catch (e) {
          console.warn('Failed to enrich user info for all history logs:', e && e.message ? e.message : e);
          for (const row of rows) row.user = null;
        }
      } else {
        for (const row of rows) row.user = null;
      }
  // Filter out Device Heartbeat logs (defensive, in case any slip through)
  return rows.filter(row => row.action !== 'Device Heartbeat');
  } finally {
    conn.release();
  }
}

module.exports = {
  getUserHistoryLogs,
  getAllHistoryLogs,
};
