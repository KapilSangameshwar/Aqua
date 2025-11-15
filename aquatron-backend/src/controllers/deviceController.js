const pool = require('../db/mysql');
// Set Vout Table for device
exports.setVoutTable = async (req, res, next) => {
  try {
    const voutTable = req.body;
    if (!Array.isArray(voutTable)) {
      return res.status(400).json({ error: 'Vout table must be an array.' });
    }
    // Build payload: [symbol, vout_base, freq] for each element
    // Example: symbol as 2 bytes (ASCII), vout_base as float32, freq as uint16
    const payload = Buffer.alloc(voutTable.length * (2 + 4 + 2));
    voutTable.forEach((row, i) => {
      const offset = i * 8;
      // Symbol: 2 bytes (pad or slice)
      const sym = (row.symbol || '').padEnd(2, ' ').slice(0, 2);
      payload.write(sym, offset, 2, 'ascii');
      // vout_base: float32
      payload.writeFloatLE(Number(row.vout_base) || 0, offset + 2);
      // freq: uint16
      payload.writeUInt16LE(Number(row.freq) || 0, offset + 6);
    });
    // Send to device
    const result = await sendCommandToSTM32(CMD_SEND_SW_PARAMETERS, payload);
    res.json({ success: true, message: 'Vout table sent to device.', result });
  } catch (err) {
    next(err);
  }
};
const deviceService = require('../services/deviceService');
// Get all registered devices
// In-memory online device tracking
const onlineDevices = new Set();

// Listen for device-status events to update online status
function setupDeviceStatusListener(io) {
  io.on('connection', (socket) => {
    socket.on('device-status', (data) => {
      if (data && data.deviceId) {
        if (data.online) {
          onlineDevices.add(data.deviceId);
        } else {
          onlineDevices.delete(data.deviceId);
        }
      }
    });
  });
}
exports.setupDeviceStatusListener = setupDeviceStatusListener;

exports.getRegisteredDevices = async (req, res, next) => {
  try {
    const devices = await deviceService.getRegisteredDevices();
    // Add online status to each device
    const devicesWithStatus = devices.map(d => ({
      ...d,
      online: onlineDevices.has(d.deviceId)
    }));
    res.json(devicesWithStatus);
  } catch (err) {
    next(err);
  }
};

// Register a device (deviceId, customName)
exports.registerDevice = async (req, res, next) => {
  try {
    const { deviceId, customName, latitude, longitude } = req.body;
    if (!deviceId || !customName) {
      return res.status(400).json({ message: 'deviceId and customName are required.' });
    }
    await deviceService.registerDevice({ deviceId, customName, latitude, longitude });
    res.json({ message: 'Device registered successfully.' });
  } catch (err) {
    next(err);
  }
};
const {
  sendCommandToSTM32,
  getDeviceStatusFromSTM32,
  requestDeviceReady,
  buildPacket,
  sendPacket,
  getFeedbackInfoFromSTM32,
  CMD_GET_DEVICE_READY,
  CMD_SEND_SW_PARAMETERS,
  CMD_SET_DEVICE_SETTINGS,
  CMD_GET_DEVICE_SETTINGS,
  setTransportMode,
  getTransportMode,
  CMD_GET_FEEDBACK_INFO,
  CMD_FEEDBACK_INFO,
  CMD_GET_ADC,
  CMD_ADC_DATA,
  CMD_GET_STAT,
  CMD_STAT_DATA
  ,wsDeviceMap
} = require('../services/deviceComm');
// --- FEEDBACK/ADC/STATISTICS CONTROLLERS ---

exports.getFeedbackInfo = async (req, res, next) => {
  try {
    const preferredTransport = req.query.transport || req.headers['x-transport'] || req.body.transport;
    // Wait for feedback-info event from STM32
    const result = await getFeedbackInfoFromSTM32(preferredTransport);
    // Emit feedback-info event to the requesting user's socket using x-socket-id header
    const io = req.app && req.app.get('io');
    const socketId = req.headers['x-socket-id'];
    if (io && socketId) {
      io.to(socketId).emit('feedback-info', result);
    } else if (io) {
      io.emit('feedback-info', result);
    }
    res.json(result);
  } catch (err) { next(err); }
};

exports.getADCData = async (req, res, next) => {
  try {
    const preferredTransport = req.query.transport || req.headers['x-transport'] || req.body.transport;
    // No payload needed for ADC data request
    const result = await sendCommandToSTM32(CMD_GET_ADC, undefined, preferredTransport);
    res.json(result);
  } catch (err) { next(err); }
};

exports.getStatistics = async (req, res, next) => {
  try {
    const preferredTransport = req.query.transport || req.headers['x-transport'] || req.body.transport;
    // No payload needed for statistics request
    const result = await sendCommandToSTM32(CMD_GET_STAT, undefined, preferredTransport);
    res.json(result);
  } catch (err) { next(err); }
};

const TestLog = require('../models/HistoryLog'); // ✅ New import

// Helper to convert hex string to Buffer
function hexToBuffer(hex) {
  if (!hex) return Buffer.alloc(0);
  return Buffer.from(hex, 'hex');
}

exports.getDeviceStatus = async (req, res, next) => {
  try {
    const preferredTransport = req.query.transport || req.headers['x-transport'];
    const status = await getDeviceStatusFromSTM32(preferredTransport);
    res.json(status);
  } catch (err) { next(err); }
};

// Static lookup table for vout_base and freq
const ELEMENT_PROFILES = {
  Li: { vout_base: 3.71, freq: 2226 },
  Ca: { vout_base: 2.95, freq: 1765 },
  Na: { vout_base: 3.032, freq: 1818 },
  Cl: { vout_base: 3.916, freq: 2351 },
  Fe: { vout_base: 4.558, freq: 2739 },
  Zn: { vout_base: 4.167, freq: 2504 },
  Cu: { vout_base: 4.557, freq: 2739 },
  Pb: { vout_base: 3.321, freq: 1988 },
  Mg: { vout_base: 3.63, freq: 2175 },
  Mn: { vout_base: 4.497, freq: 2697 },
  Cd: { vout_base: 3.711, freq: 2228 },
  K:  { vout_base: 2.454, freq: 1466 },
  B:  { vout_base: 5.256, freq: 3161 },
  F:  { vout_base: 3.896, freq: 2340 },
  Mo: { vout_base: 4.147, freq: 2486 },
  Ni: { vout_base: 4.661, freq: 2797 },
  Se: { vout_base: 3.423, freq: 2052 },
  Si: { vout_base: 3.814, freq: 2287 },
  Ag: { vout_base: 4.043, freq: 2428 },
  As: { vout_base: 3.711, freq: 2228 },
  Hg: { vout_base: 3.568, freq: 2140 },
  P:  { vout_base: 3.402, freq: 2041 },
  Al: { vout_base: 4.065, freq: 2439 },
  Cr: { vout_base: 1.343, freq: 797 },
  Co: { vout_base: 4.66, freq: 2797 },
  Ba: { vout_base: 2.598, freq: 1554 },
  Am: { vout_base: 3.341, freq: 1999 },
  NO: { vout_base: 4.660, freq: 2797 }
};

// Helper: build payload for CMD_SEND_SW_PARAMETERS (now includes vout_base and freq)
function buildSWParametersPayload(elements) {
  if (!Array.isArray(elements) || elements.length < 1) {
    throw new Error('Invalid elements array (must have at least 1 element)');
  }
  // Cap by 512-byte payload: 1 + 4*N <= 512 => N <= 127
  const maxElements = Math.min(elements.length, 127);
  const payload = Buffer.alloc(1 + maxElements * 4);
  payload[0] = maxElements;
  elements.slice(0, maxElements).forEach((el, i) => {
    const symbol = el.symbol || '';
    const base = 1 + i * 4;
    payload[base] = symbol.charCodeAt(0) || 0;
    payload[base + 1] = symbol.charCodeAt(1) || 0;
    payload.writeUInt16LE(el.quantity || 0, base + 2);
  });
  return payload;
}

// Helper: build payload for CMD_SET_DEVICE_SETTINGS
function buildDeviceSettingsPayload({ freefall, hptf, feedbackEnabled, tolerance, harmonic, duration_ms, vout_table }) {
  const count = Array.isArray(vout_table) ? vout_table.length : 0;
  // Cap by 512-byte payload: 10 + 11*N <= 512 => N <= 45
  const maxCount = Math.min(count, 45);
  const payload = Buffer.alloc(10 + maxCount * 11);
  // Preferred header (10 bytes): freefall(2), hptf(2), harmonic(1), duration_ms(2), element_count(1), feedback_enabled(1), tolerance_scaled(1)
  payload.writeInt16LE(Number.isInteger(freefall) ? freefall : 0, 0);
  payload.writeInt16LE(Number.isInteger(hptf) ? hptf : 0, 2);
  payload[4] = Number.isInteger(harmonic) ? harmonic : 0; // 0=FULL, 1=HALF, 2=QUARTER
  payload.writeUInt16LE(Number.isInteger(duration_ms) ? duration_ms : 0, 5);
  payload[7] = maxCount;
  payload[8] = feedbackEnabled ? 1 : 0;
  const tolScaled = Math.max(0, Math.min(255, Math.round((typeof tolerance === 'number' ? tolerance : 0) * 1000)));
  payload[9] = tolScaled;
  // Elements: each 11 bytes: symbol(3), vout_base(float32), freq(uint32)
  for (let i = 0; i < maxCount; i++) {
    const row = vout_table[i] || {};
    const sym = String(row.symbol || '').padEnd(3, ' ').slice(0, 3);
  const base = 10 + i * 11;
    payload[base] = sym.charCodeAt(0) & 0x7F;
    payload[base + 1] = sym.charCodeAt(1) & 0x7F;
    payload[base + 2] = sym.charCodeAt(2) & 0x7F;
    payload.writeFloatLE(Number(row.vout_base) || 0, base + 3);
    payload.writeUInt32LE(Number(row.freq) || 0, base + 7);
  }
  return payload;
}

exports.sendDeviceCommand = async (req, res, next) => {
  try {
    const { cmd, elements, settings, transport, deviceId } = req.body;
    let payload = Buffer.alloc(0);

    // 🎯 Build payload for the actual command
    if (cmd === CMD_SEND_SW_PARAMETERS) {
      payload = buildSWParametersPayload(elements);
    } else if (cmd === CMD_SET_DEVICE_SETTINGS) {
      payload = buildDeviceSettingsPayload(settings);
    }

    // Debug: Log command, transport, and deviceId
    console.log('[DeviceController] Sending command:', cmd, 'Transport:', transport, 'DeviceId:', deviceId);
    if (cmd === CMD_SEND_SW_PARAMETERS) {
      console.log('[DeviceController] STP payload:', payload.toString('hex'));
    }

    // ✅ For both SW_PARAMS and SETTINGS, send CMD_GET_DEVICE_READY first, then the command
    let result;
    if (cmd === CMD_SEND_SW_PARAMETERS || cmd === CMD_SET_DEVICE_SETTINGS) {
      // First send CMD_GET_DEVICE_READY to prompt microcontroller
      const readyPacket = buildPacket(CMD_GET_DEVICE_READY);
      sendPacket(readyPacket, transport, deviceId);
      console.log('[DeviceController] Sent CMD_GET_DEVICE_READY');
      // Wait a moment for the microcontroller to process the ready request
      await new Promise(resolve => setTimeout(resolve, 500));
      // Then send the actual command
      result = await sendCommandToSTM32(cmd, payload, transport, deviceId);
      console.log('[DeviceController] Sent command result:', result);
    } else {
      // For other commands, send directly
      result = await sendCommandToSTM32(cmd, payload, transport, deviceId);
      console.log('[DeviceController] Sent command result:', result);
    }

    // ✅ Save log to DB if user is logged in
    if (req.user && req.user.id) {
      const action = cmd === CMD_SEND_SW_PARAMETERS ? 'Send SW Parameters' : 
               cmd === CMD_SET_DEVICE_SETTINGS ? 'Set Device Settings' : 
               'Device Command';
      let deviceId = result && result.deviceId;
      if (!deviceId) {
        // Fallback: query most recent heartbeat device_id from history_logs (MySQL)
        try {
          const [rows] = await pool.query(
            'SELECT device_id FROM history_logs WHERE action = ? AND device_id IS NOT NULL ORDER BY timestamp DESC LIMIT 1',
            ['Device Heartbeat']
          );
          if (rows && rows.length && rows[0].device_id) {
            deviceId = rows[0].device_id;
          }
        } catch (e) {
          // Non-fatal; proceed without deviceId
          console.warn('HistoryLog lookup failed for recent heartbeat device ID:', e && e.message ? e.message : e);
        }
      }
      await TestLog.create({
        deviceId,
        user: req.user.id,
        userId: req.user.id.toString(),
        action: action,
        command: cmd,
        parameters: { cmd, elements, settings },
        elements: elements || undefined,
        settings: settings || undefined,
        deviceResponse: { success: true }
      }).catch(e => {
        console.error('❌ Failed to create history log for Send SW Parameters:', e.message, {
          deviceId,
          userId: req.user.id,
          action,
          errorCode: e.code
        });
      });
    }

    // If command was successful and device is ready, the system is now ready for next input
    if (result.deviceReady) {
      console.log('Command completed successfully. Device ready for next input.');
    }

    res.json(result);
  } catch (err) {
    next(err);
  }
};


// exports.sendDeviceCommand = async (req, res, next) => {
//   try {
//     const { cmd, elements, settings } = req.body;
//     let payload = Buffer.alloc(0);

//     if (cmd === CMD_SEND_SW_PARAMETERS) {
//       payload = buildSWParametersPayload(elements);
//     } else if (cmd === CMD_SET_DEVICE_SETTINGS) {
//       payload = buildDeviceSettingsPayload(settings);
//     }

//     const result = await sendCommandToSTM32(cmd, payload);

//     // ✅ Save test log (if user is logged in)
//     if (req.user && req.user._id) {
//       await TestLog.create({
//         user: req.user._id,
//         command: cmd,
//         elements: elements || undefined,
//         settings: settings || undefined
//       });
//     }

//     res.json(result);
//   } catch (err) {
//     next(err);
//   }
// };

const fs = require('fs');
exports.getDeviceSettings = async (req, res, next) => {
  try {
    const preferredTransport = req.query.transport || req.headers['x-transport'] || req.body.transport;
    const deviceId = req.query.deviceId || req.body.deviceId; // ✅ Check query params first for GET request
    
    console.log('[getDeviceSettings] DeviceId:', deviceId, 'Transport:', preferredTransport);
    
    // Use the hardcoded hex packet for get device settings: aa07 0000 ad 55 (CMD_GET_DEVICE_SETTINGS = 0x07, checksum = 0xAD)
    const packet = Buffer.from('aa070000ad55', 'hex');
    const { sendPacket, internalEvents } = require('../services/deviceComm');
    
    // Set up event listener BEFORE sending packet to avoid race condition
    let responded = false;
    
    function handler(data) {
      if (responded) return;
      clearTimeout(timeout);
      responded = true;
      console.log('[getDeviceSettings] Received device-settings event:', data);
      res.json(data);
    }
    
    // Register listener FIRST using .once() to auto-remove after first event
    internalEvents.once('device-settings', handler);
    
    const timeout = setTimeout(() => {
      if (!responded) {
        internalEvents.off('device-settings', handler);
        responded = true;
        console.log('[getDeviceSettings] Timeout waiting for device settings response');
        res.status(202).json({ status: 'pending', message: 'Timeout waiting for device settings from device' });
      }
    }, 10000); // 10 seconds timeout
    
    console.log('[getDeviceSettings] Sending packet:', packet.toString('hex'), 'to deviceId:', deviceId);
    
    // Send the raw packet directly, targeting deviceId if provided
    const sendResult = sendPacket(packet, preferredTransport, deviceId);
    console.log('[getDeviceSettings] Packet send result:', sendResult);
  } catch (err) { next(err); }
};

exports.setDeviceSettings = async (req, res, next) => {
  try {
    const payload = buildDeviceSettingsPayload(req.body);

    // Send CMD_GET_DEVICE_READY first, then the command
    const readyPacket = buildPacket(CMD_GET_DEVICE_READY);
    sendPacket(readyPacket);

    // Wait a moment for the microcontroller to process the ready request
    await new Promise(resolve => setTimeout(resolve, 500));

    const preferredTransport = req.query.transport || req.headers['x-transport'] || req.body.transport;
    const result = await sendCommandToSTM32(CMD_SET_DEVICE_SETTINGS, payload, preferredTransport);

    // If the command wasn't actually sent, return 202/pending to make the failure explicit
    const wasSent = result && (result.sent === true || result.sent === 'true');
    if (!wasSent) {
      // Try to find a recent heartbeat device id as a fallback
      let fallbackDeviceId = null;
      try {
        const [rows] = await pool.query(
          'SELECT device_id FROM history_logs WHERE action = ? AND device_id IS NOT NULL ORDER BY timestamp DESC LIMIT 1',
          ['Device Heartbeat']
        );
        if (rows && rows.length && rows[0].device_id) fallbackDeviceId = rows[0].device_id;
      } catch (e) {
        // ignore lookup errors
      }
      if (!fallbackDeviceId && !(result && result.deviceId)) {
        return res.status(202).json({ status: 'pending', message: 'Command not delivered: no device connected or transport unavailable', result });
      }
      // otherwise continue and allow logging to use fallback device id
    }

    if (req.user && req.user.id) {
      // Get current transport mode
      const currentTransportMode = getTransportMode();

      // Prefer device id reported by sendCommandToSTM32, otherwise fall back to recent heartbeat
      let deviceId = result && result.deviceId;
      if (!deviceId) {
        try {
          // Try to find any recent device id that reported either a heartbeat or feedback
          const since = new Date(Date.now() - 24 * 60 * 60 * 1000); // last 24 hours
          const ids = await TestLog.getRecentHeartbeatDeviceIds(since);
          if (Array.isArray(ids) && ids.length > 0) deviceId = ids[0];
        } catch (e) {
          // Last-resort fallback: query both Device Heartbeat and Device Feedback actions
          try {
            const [rows] = await pool.query(
              'SELECT device_id FROM history_logs WHERE (action = ? OR action = ?) AND device_id IS NOT NULL ORDER BY timestamp DESC LIMIT 1',
              ['Device Heartbeat', 'Device Feedback']
            );
            if (rows && rows.length && rows[0].device_id) deviceId = rows[0].device_id;
          } catch (err) {
            console.warn('HistoryLog lookup failed for recent heartbeat/device feedback ID:', err && err.message ? err.message : err);
          }
        }
        // If still not found (for example when DB is unreachable on local dev), try in-memory WS map
        if (!deviceId) {
          try {
            if (wsDeviceMap && typeof wsDeviceMap === 'object' && wsDeviceMap.size > 0) {
              let latestId = null;
              let latestTs = 0;
              for (const [dId, entry] of wsDeviceMap.entries()) {
                const ts = entry && entry.lastHeartbeat ? entry.lastHeartbeat : 0;
                if (ts > latestTs) { latestTs = ts; latestId = dId; }
              }
              if (latestId) deviceId = latestId;
            }
          } catch (err) {
            // ignore in-memory fallback errors
          }
        }
  }

  await TestLog.create({
        deviceId,
        user: req.user.id,
        userId: req.user.id.toString(),
        action: 'Set Device Settings',
        command: CMD_SET_DEVICE_SETTINGS,
        parameters: {
          cmd: CMD_SET_DEVICE_SETTINGS,
          settings: req.body,
          transport: preferredTransport || currentTransportMode
        },
        settings: req.body,
        transportMode: preferredTransport || currentTransportMode,
        deviceResponse: {
          success: result && result.success !== false,
          message: result && (result.message || 'Settings update attempted'),
          timestamp: new Date()
        }
      }).catch(e => {
        console.error('❌ Failed to create history log for Set Device Settings:', e.message, {
          deviceId,
          userId: req.user.id,
          errorCode: e.code
        });
      });
    }

    res.json(result);
  } catch (err) { next(err); }
};

exports.sendSWParameters = async (req, res, next) => {
  try {
    console.log('🔍 sendSWParameters called with:', req.body);
    console.log('🔍 User info:', req.user);
    
    const payload = buildSWParametersPayload(req.body.elements);
    
    // Send CMD_GET_DEVICE_READY first, then the command
    const readyPacket = buildPacket(CMD_GET_DEVICE_READY);
    sendPacket(readyPacket);
    
    // Wait a moment for the microcontroller to process the ready request
    await new Promise(resolve => setTimeout(resolve, 500));
    
  const preferredTransport = req.query.transport || req.headers['x-transport'] || req.body.transport || 'wifi';
  const deviceId = req.body.deviceId;
  const result = await sendCommandToSTM32(CMD_SEND_SW_PARAMETERS, payload, preferredTransport, deviceId);
    
    console.log('🔍 Device command result:', result);
    
    // ✅ Always attempt to record a history log for Send SW Parameters,
    // even if the request is unauthenticated or the device wasn't connected.
    // This ensures the history shows which elements were attempted and who
    // triggered the action (if available).
    try {
      const elementCount = Array.isArray(req.body.elements) ? req.body.elements.length : 0;
      const totalQuantity = Array.isArray(req.body.elements) ? req.body.elements.reduce((sum, el) => sum + (el.quantity || 0), 0) : 0;
      const currentTransportMode = getTransportMode();

      let deviceId = result && result.deviceId;
      if (!deviceId) {
        try {
          const [rows] = await pool.query(
            'SELECT device_id FROM history_logs WHERE action = ? AND device_id IS NOT NULL ORDER BY timestamp DESC LIMIT 1',
            ['Device Heartbeat']
          );
          if (rows && rows.length && rows[0].device_id) deviceId = rows[0].device_id;
        } catch (e) {
          console.warn('HistoryLog lookup failed for recent heartbeat device ID:', e && e.message ? e.message : e);
        }
      }

      const userId = (req.user && (req.user.id || req.user._id || req.user.userId)) ? String(req.user.id || req.user._id || req.user.userId) : null;

      const logEntryId = await TestLog.create({
        deviceId: deviceId || null,
        userId: userId,
        action: 'Send SW Parameters',
        command: CMD_SEND_SW_PARAMETERS,
        parameters: {
          cmd: CMD_SEND_SW_PARAMETERS,
          elements: req.body.elements,
          transport: preferredTransport || currentTransportMode
        },
        elements: Array.isArray(req.body.elements) ? req.body.elements.map(el => {
          const profile = ELEMENT_PROFILES[el.symbol] || { vout_base: 0, freq: 0 };
          return {
            symbol: el.symbol,
            name: el.name || el.symbol,
            quantity: el.quantity || 0,
            vout_base: profile.vout_base,
            freq: profile.freq
          };
        }) : [],
        transportMode: preferredTransport || currentTransportMode,
        deviceResponse: {
          // Consider multiple possible success indicators returned by sendCommandToSTM32
          success: Boolean(result && (result.sent === true || result.success === true || result.ack === true)),
          message: result && (result.message || (result.sent ? 'Parameters sent successfully' : 'Device not connected')),
          error: result && result.error || null,
          timestamp: new Date()
        },
        elementCount: elementCount,
        totalQuantity: totalQuantity
      });
      console.log('✅ TestLog created (id):', logEntryId);
    } catch (logError) {
      console.error('❌ Error creating TestLog for Send SW Parameters:', logError);
    }
    
    res.json(result);
  } catch (err) { 
    console.error('❌ Error in sendSWParameters:', err);
    next(err); 
  }
};

exports.requestDeviceReady = async (req, res, next) => {
  try {
    const preferredTransport = req.query.transport || req.headers['x-transport'] || req.body.transport;
    const deviceId = req.body && req.body.deviceId;
    try {
      const result = await requestDeviceReady(preferredTransport, deviceId);
      res.json(result);
    } catch (err) {
      // Return 202 Accepted on common transient cases instead of hard 500
      const msg = String(err.message || '');
      if (/timeout/i.test(msg) || /IO not initialized/i.test(msg) || /No connection/i.test(msg) || /not connected/i.test(msg)) {
        return res.status(202).json({ status: 'pending', message: msg || 'Device ready response not received yet' });
      }
      throw err;
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.sendDebugPacket = async (req, res, next) => {
  try {
    const { cmd, payload, description, transport } = req.body;
    
    // Validate command
    if (!cmd || isNaN(cmd)) {
      return res.status(400).json({ error: 'Invalid command' });
    }

    // Convert payload from hex string to buffer
    let payloadBuffer = Buffer.alloc(0);
    if (payload) {
      try {
        payloadBuffer = Buffer.from(payload, 'hex');
      } catch (err) {
        return res.status(400).json({ error: 'Invalid payload format' });
      }
    }

    // Send the debug packet
    const result = await sendCommandToSTM32(cmd, payloadBuffer, transport);

    // Log the debug action (MySQL-backed HistoryLog)
    if (req.user && req.user.id) {
      let deviceId = result && result.deviceId;
      if (!deviceId) {
        try {
          // Fallback: get any recent deviceId that reported heartbeat/feedback in last 24h
          const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
          const ids = await TestLog.getRecentHeartbeatDeviceIds(since);
          if (Array.isArray(ids) && ids.length > 0) {
            deviceId = ids[0];
          }
        } catch (e) {
          // Non-fatal; proceed without deviceId
          console.warn('HistoryLog lookup failed for recent heartbeat device IDs:', e.message);
        }
      }
      await TestLog.create({
        deviceId,
        userId: req.user.id.toString(),
        action: 'Debug Packet',
        command: cmd,
        parameters: { cmd, payload, description },
        debug: true
      }).catch(e => {
        console.error('❌ Failed to create history log for Debug Packet:', e.message, {
          deviceId,
          userId: req.user.id,
          errorCode: e.code
        });
      });
    }

    res.json({
      success: true,
      message: 'Debug packet sent successfully',
      result,
      timestamp: new Date().toISOString()
    });
  } catch (err) { 
    next(err); 
  }
};

exports.getTransportMode = (req, res) => {
  res.json({ mode: getTransportMode() });
};

exports.setTransportMode = (req, res) => {
  try {
    const { mode } = req.body;
    const updated = setTransportMode(mode);
    res.json({ success: true, mode: updated });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
};

exports.setVoutTable = async (req, res, next) => {
  try {
    const deviceId = req.query.deviceId || req.body.deviceId;
    const voutTable = req.body; // Array of { symbol, vout_base, freq }
    
    console.log('[setVoutTable] DeviceId:', deviceId, 'Elements:', Array.isArray(voutTable) ? voutTable.length : 'not an array');
    
    if (!Array.isArray(voutTable) || voutTable.length === 0) {
      return res.status(400).json({ error: 'Invalid vout table data' });
    }
    
    // Build CMD_SET_DEVICE_SETTINGS packet with current settings + new vout table
    const { sendPacket, internalEvents } = require('../services/deviceComm');
    
    // First, get current device settings to preserve non-vout settings
    // For now, use defaults - you can enhance this to fetch current settings first
    const freefall = 10;
    const hptf = 500;
    const feedback_enabled = 1;
    const feedback_tolerance = 29; // 0.029 * 1000
    const harmonic = 'HALF'; // 0=FULL, 1=HALF, 2=QUARTER
    const duration_ms = 7000;
    
    // Build payload
    const payload = Buffer.alloc(10 + (voutTable.length * 11));
    let pos = 0;
    
    // Pack basic settings
    payload.writeInt16LE(freefall, pos); pos += 2;
    payload.writeInt16LE(hptf, pos); pos += 2;
    payload.writeUInt8(feedback_enabled, pos); pos += 1;
    payload.writeUInt8(feedback_tolerance, pos); pos += 1;
    const harmonic_val = harmonic === 'HALF' ? 1 : (harmonic === 'QUARTER' ? 2 : 0);
    payload.writeUInt8(harmonic_val, pos); pos += 1;
    payload.writeUInt16LE(duration_ms, pos); pos += 2;
    payload.writeUInt8(voutTable.length, pos); pos += 1;
    
    // Pack element data
    for (const element of voutTable) {
      // Symbol (3 bytes, pad with null)
      const symbolBytes = Buffer.from((element.symbol || '').padEnd(3, '\0'), 'ascii');
      symbolBytes.copy(payload, pos, 0, 3); pos += 3;
      
      // Vout base (4 bytes float)
      payload.writeFloatLE(parseFloat(element.vout_base) || 0, pos); pos += 4;
      
      // Frequency (4 bytes uint32)
      payload.writeUInt32LE(parseInt(element.freq) || 0, pos); pos += 4;
    }
    
    // Build packet: [AA][06][LEN_LO][LEN_HI][PAYLOAD][CHK][55]
    const packetBuf = Buffer.alloc(6 + pos);
    packetBuf[0] = 0xAA; // Header
    packetBuf[1] = 0x06; // CMD_SET_DEVICE_SETTINGS
    packetBuf.writeUInt16LE(pos, 2); // Length
    payload.copy(packetBuf, 4, 0, pos); // Payload
    
    // Calculate checksum (XOR including header)
    let checksum = 0;
    for (let i = 0; i < 4 + pos; i++) {
      checksum ^= packetBuf[i];
    }
    packetBuf[4 + pos] = checksum;
    packetBuf[5 + pos] = 0x55; // End marker
    
    console.log('[setVoutTable] Sending packet:', packetBuf.toString('hex').substring(0, 100) + '...');
    
    // Send packet
    const sendResult = sendPacket(packetBuf, 'auto', deviceId);
    console.log('[setVoutTable] Packet send result:', sendResult);
    
    // Wait for ACK response
    let responded = false;
    
    function handler(data) {
      if (responded) return;
      clearTimeout(timeout);
      responded = true;
      console.log('[setVoutTable] Received ACK:', data);
      if (data.ack) {
        res.json({ success: true, message: 'Vout table updated and saved to flash' });
      } else {
        res.status(500).json({ success: false, error: data.message || 'Device rejected settings' });
      }
    }
    
    internalEvents.once('device-ack', handler);
    
    const timeout = setTimeout(() => {
      if (!responded) {
        internalEvents.off('device-ack', handler);
        responded = true;
        console.log('[setVoutTable] Timeout waiting for ACK');
        res.status(202).json({ status: 'pending', message: 'Settings sent but no confirmation received' });
      }
    }, 5000);
    
  } catch (err) {
    next(err);
  }
};
