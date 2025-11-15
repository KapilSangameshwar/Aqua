// Wait for CMD_FEEDBACK_INFO response and return parsed feedback info
function getFeedbackInfoFromSTM32(preferredTransport) {
  return new Promise(async (resolve, reject) => {
    try {
      // Attach event handler BEFORE sending the command
      function handler(data) {
        clearTimeout(timeout);
        if (ioRef) ioRef.off('feedback-info', handler);
        console.log('[FeedbackInfo] feedback-info event received:', data);
        resolve(data); // Return the full structured object
      }
      if (ioRef) {
        ioRef.on('feedback-info', handler);
        console.log('[FeedbackInfo] Event handler attached for feedback-info');
      }
      // Timeout for response
      const timeout = setTimeout(() => {
        if (ioRef) ioRef.off('feedback-info', handler);
        reject(new Error('Timeout waiting for feedback info from STM32'));
      }, 3000);
  // Send get device ready and feedback info requests as a single combined binary message
  const readyPacket = buildPacket(CMD_GET_DEVICE_READY);
  // Hardcoded new-format packet for CMD_GET_FEEDBACK_INFO: [AA, 09, 00, 00, A3, 55]
  const feedbackPacket = Buffer.from([0xAA, 0x09, 0x00, 0x00, 0xA3, 0x55]);
  const combined = Buffer.concat([readyPacket, feedbackPacket]);
  console.log(`[SEND] Combined DeviceReady+FeedbackInfoRequest: ${combined.toString('hex')} via ${preferredTransport || 'auto'}`);
  const result = sendPacket(combined, preferredTransport);
  console.log(`[SEND] Combined sent via ${result.via || 'unknown'}: ${result.sent ? 'OK' : 'FAIL'} (${result.error || ''})`);
    } catch (err) {
      reject(err);
    }
  });
}
// --- FEEDBACK INFO PACKET CONSTANTS ---
const FEEDBACK_INFO_CMD = 0x0A;
const FEEDBACK_INFO_PAYLOAD_LEN = 47;
const FEEDBACK_INFO_PACKET_LEN = 1 + 1 + 2 + FEEDBACK_INFO_PAYLOAD_LEN + 1 + 1; // header+cmd+len(2)+payload+checksum+end


// --- SEND FEEDBACK INFO REQUEST ---
function sendFeedbackInfoRequest(preferredTransport) {
  // Hardcoded new-format packet for CMD_GET_FEEDBACK_INFO: [AA, 09, 00, 00, A3, 55]
  const FEEDBACK_INFO_REQUEST = Buffer.from([0xAA, 0x09, 0x00, 0x00, 0xA3, 0x55]);
  console.log(`[SEND] FeedbackInfoRequest: ${FEEDBACK_INFO_REQUEST.toString('hex')} via ${preferredTransport || 'auto'}`);
  if (preferredTransport === 'serial' || !preferredTransport) {
    if (serialPort) {
      serialPort.write(FEEDBACK_INFO_REQUEST);
      console.log('[SEND] FeedbackInfoRequest sent via serial');
    }
  } else {
    // fallback to old sendPacket for other transports
    const result = sendPacket(FEEDBACK_INFO_REQUEST, preferredTransport);
    console.log(`[SEND] FeedbackInfoRequest sent via ${result.via || 'unknown'}: ${result.sent ? 'OK' : 'FAIL'} (${result.error || ''})`);
  }
}

// --- UART and WS Feedback Buffer Handlers (must be after serialPort/wsClient declarations) ---
// Wait for CMD_DEVICE_SETTINGS response and return parsed settings
function getDeviceSettingsFromSTM32(preferredTransport) {
  return new Promise(async (resolve, reject) => {
    try {
      // Listen for device-settings event ONCE
      const timeout = setTimeout(() => {
        if (ioRef) ioRef.off('device-settings', handler);
        reject(new Error('Timeout waiting for device settings from STM32'));
      }, 3000);
      function handler(data) {
        clearTimeout(timeout);
        if (ioRef) ioRef.off('device-settings', handler);
        console.log('[DeviceSettings] device-settings event received:', data);
        resolve(data); // Return the full structured object
      }
      if (ioRef) ioRef.on('device-settings', handler);
      await sendCommandToSTM32(CMD_GET_DEVICE_SETTINGS, undefined, preferredTransport);
    } catch (err) {
      reject(err);
    }
  });
}
// Add heartbeat logs to HistoryLog (TestLog) when device heartbeat is received
const TestLog = require('../models/HistoryLog');
const { SerialPort } = require('serialport');
const { EventEmitter } = require('events');
const net = require('net');
const WebSocket = require('ws');
let wsServer = null;
// Map deviceId -> { conn, lastHeartbeat: number(ms since epoch), source }
const wsDeviceMap = new Map(); // deviceId -> { conn, lastHeartbeat, source }

// Internal event emitter for backend-to-backend communication
const internalEvents = new EventEmitter();

let noble = null;
try {
  noble = require('@abandonware/noble');
} catch (e) {
  console.warn('[BLE] @abandonware/noble not installed. BLE features are disabled.');
}

// STM32/ESP32 protocol constants
const PKT_HEADER = 0xAA;
const PKT_END = 0x55;
// New protocol: 2-byte little-endian payload length
const PKT_MAX_PAYLOAD = 512;
const PKT_MAX_PACKET_SIZE = 1 + 1 + 2 + PKT_MAX_PAYLOAD + 1 + 1;

// Mutable handles injected from setup modules
let serialPort = null; // assigned by setupSerial via setSerialPort()
let wsClient = null;   // reserved for potential direct WS client usage
// Global references
let ioRef = null;      // Socket.IO reference injected by setup functions
let transportMode = 'auto'; // default transport mode

// Incoming stream buffers per transport
let serialBuffer = Buffer.alloc(0);
let wsBuffer = Buffer.alloc(0);
let tcpBuffer = Buffer.alloc(0);
let udpBuffer = Buffer.alloc(0);

// --- Protocol command constants (must match firmware) ---
const CMD_DEVICE_ONLINE = 0x01;          // Heartbeat/online status
const CMD_GET_DEVICE_READY = 0x02;       // Request device to be ready
const CMD_DEVICE_IS_READY = 0x03;        // Device reports ready
const CMD_SEND_SW_PARAMETERS = 0x04;     // Send SWP params
const CMD_DATA_ACK = 0x05;               // Generic ACK/NACK with optional message
const CMD_SET_DEVICE_SETTINGS = 0x06;    // Send device settings
const CMD_GET_DEVICE_SETTINGS = 0x07;    // Request device settings
const CMD_DEVICE_SETTINGS = 0x08;        // ✅ FIX: Response code is 0x08, NOT 0x07!
const CMD_GET_FEEDBACK_INFO = 0x09;      // Request combined feedback packet
const CMD_FEEDBACK_INFO = 0x0A;          // Combined feedback response
const CMD_GET_ADC = 0x22;                // Request ADC data
const CMD_ADC_DATA = 0x23;               // ADC data response
const CMD_GET_STAT = 0x24;               // Request statistics
const CMD_STAT_DATA = 0x25;              // Statistics response

let blePeripheral = null;
let bleCharacteristic = null;
let bleConnected = false;
let bleStatus = { connected: false, scanning: false, error: null };
const SERVICE_UUID = 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx';
const CHARACTERISTIC_UUID = 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx';
function setupBLE(io) {
  ioRef = io;
  if (!noble) {
    console.warn('[BLE] noble not available, skipping BLE setup.');
    return;
  }
  noble.on('stateChange', async (state) => {
    if (state === 'poweredOn') {
      bleStatus.scanning = true;
      noble.startScanning([SERVICE_UUID], false);
    } else {
      noble.stopScanning();
      bleStatus.scanning = false;
    }
  });
  noble.on('discover', async (peripheral) => {
    if (blePeripheral) return; // Already connected
    blePeripheral = peripheral;
    noble.stopScanning();
    bleStatus.scanning = false;
    peripheral.connect((err) => {
      if (err) {
        bleStatus.error = err.message;
        io.emit('device-error', 'BLE connect error: ' + err.message);
        return;
      }
      bleConnected = true;
      bleStatus.connected = true;
      io.emit('device-status', { online: true, via: 'bluetooth', status: 'ble_connected', timestamp: new Date().toISOString() });
      peripheral.discoverSomeServicesAndCharacteristics([SERVICE_UUID], [CHARACTERISTIC_UUID], (err, services, characteristics) => {
        if (err || !characteristics.length) {
          bleStatus.error = err ? err.message : 'Characteristic not found';
          io.emit('device-error', 'BLE discover error: ' + bleStatus.error);
          return;
        }
        bleCharacteristic = characteristics[0];
        // Subscribe to notifications
        bleCharacteristic.on('data', (data, isNotification) => {
          processIncomingBuffer(Buffer.from(data), 'bluetooth');
        });
        bleCharacteristic.subscribe((err) => {
          if (err) io.emit('device-error', 'BLE subscribe error: ' + err.message);
        });
      });
    });
    peripheral.on('disconnect', () => {
      bleConnected = false;
      bleStatus.connected = false;
      blePeripheral = null;
      bleCharacteristic = null;
      io.emit('device-status', { online: false, via: 'bluetooth', status: 'ble_disconnected', timestamp: new Date().toISOString() });
      noble.startScanning([SERVICE_UUID], false);
      bleStatus.scanning = true;
    });
  });
}

function normalizeTransportName(name) {
  if (!name) return undefined;
  const n = String(name).toLowerCase();
  if (n === 'wifi' || n === 'ws' || n === 'websocket') return 'wifi';
  if (n === 'uart' || n === 'serial' || n === 'com') return 'uart';
  if (n === 'tcp') return 'tcp';
  if (n === 'udp') return 'udp';
  if (n === 'bluetooth' || n === 'ble') return 'bluetooth';
  if (n === 'auto') return 'auto';
  return undefined;
}

// --- TCP/UDP support moved to top level ---
let tcpClient;
let udpSocket;
let udpTarget;
function isTcpReady() {
  return !!(tcpClient && tcpClient.writable);
}
function isUdpReady() {
  return !!(udpSocket);
}
function setupTCP(io) {
  ioRef = io;
  const tcpHost = process.env.TCP_HOST || '127.0.0.1';
  const tcpPort = parseInt(process.env.TCP_PORT || '8080', 10);
  tcpClient = new net.Socket();
  tcpClient.connect(tcpPort, tcpHost, () => {
    console.log('TCP connected to', tcpHost, tcpPort);
    ioRef.emit('device-status', { online: true, via: 'tcp', status: 'tcp_connected', timestamp: new Date().toISOString() });
  });
  tcpClient.on('data', (data) => {
    tcpBuffer = Buffer.concat([tcpBuffer, data]);
    processIncomingBuffer(tcpBuffer, 'tcp');
  });
  tcpClient.on('close', () => {
    ioRef.emit('device-status', { online: false, via: 'tcp', status: 'tcp_disconnected', timestamp: new Date().toISOString() });
    setTimeout(() => setupTCP(io), 2000);
  });
  tcpClient.on('error', (err) => {
    ioRef.emit('device-error', `tcp-error: ${err.message}`);
  });
}
function setupUDP(io) {
  ioRef = io;
  const udpPort = parseInt(process.env.UDP_PORT || '8081', 10);
  udpSocket = dgram.createSocket('udp4');
  udpSocket.on('message', (msg, rinfo) => {
    udpBuffer = Buffer.concat([udpBuffer, msg]);
    processIncomingBuffer(udpBuffer, 'udp');
    udpTarget = { address: rinfo.address, port: rinfo.port };
  });
  udpSocket.on('error', (err) => {
    ioRef.emit('device-error', `udp-error: ${err.message}`);
  });
  udpSocket.bind(udpPort, () => {
    console.log('UDP server listening on port', udpPort);
    ioRef.emit('device-status', { online: true, via: 'udp', status: 'udp_listening', timestamp: new Date().toISOString() });
  });
}

function isBLEReady() {
  return !!(bleCharacteristic && bleConnected);
}

function isWsReady() {
  return !!(wsClient && wsClient.readyState === WebSocket.OPEN);
}
// TCP removed
function isSerialReady() {
  return !!(serialPort && serialPort.isOpen);
}

// TCP removed

function setupWS(io, httpServer) {
  ioRef = io;
  const wsPort = process.env.WS_PORT || 8082;
  wsServer = new WebSocket.Server({ port: wsPort });
  console.log(`[WS] WebSocket server listening on port ${wsPort}`);

  // Patch ioRef.emit to also emit to socket.io clients for device-status and device-data
  const origEmit = ioRef.emit;
  ioRef.emit = function(event, ...args) {
    if (event === 'device-status' || event === 'device-data') {
      // Only emit to socket.io clients, not recursively to ioRef
      if (io && typeof io.emit === 'function' && io !== ioRef) {
        io.emit(event, ...args);
      }
    }
    // Always call the original emit for internal listeners
    return origEmit.apply(ioRef, [event, ...args]);
  };

  wsServer.on('connection', (ws, req) => {
    let deviceId = null;
    ws.on('message', (msg) => {
      // Allow deviceId registration from initial message (for ESP32)
      try {
        const data = JSON.parse(msg.toString());
        if (data.deviceId) {
          deviceId = data.deviceId;
          const alreadyPresent = wsDeviceMap.has(deviceId);
          if (alreadyPresent) {
            console.warn(`[RE-REGISTER] DeviceId '${deviceId}' is already present in wsDeviceMap. Replacing old connection.`);
            ioRef.emit('device-status', { online: true, via: 'ws', deviceId, status: 'ws_re-registered', timestamp: new Date().toISOString() });
            ws.send(JSON.stringify({ type: 're-registered', deviceId }));
          } else {
            ws.send(JSON.stringify({ type: 'registered', deviceId }));
          }
          // Replace previous entry with a richer object and update lastHeartbeat
          try {
            const prev = wsDeviceMap.get(deviceId);
            if (prev && prev.conn && prev.conn !== ws && typeof prev.conn.terminate === 'function') {
              try { prev.conn.terminate(); } catch (err) { /* ignored */ }
            }
          } catch (e) {}
          wsDeviceMap.set(deviceId, { conn: ws, lastHeartbeat: Date.now(), source: 'ws' });
          console.log(`[DEBUG] Registered deviceId: '${deviceId}' on ws (initial message). wsDeviceMap keys:`, Array.from(wsDeviceMap.keys()));
          ioRef.emit('device-status', { online: true, via: 'ws', deviceId, status: alreadyPresent ? 'ws_re-registered' : 'ws_connected', timestamp: new Date().toISOString() });
        } else if (deviceId) {
          // Handle device data
          wsBuffer = Buffer.concat([wsBuffer, Buffer.from(data.payload || [])]);
          processIncomingBuffer(wsBuffer, 'ws', deviceId);
        }
      } catch (e) {
        // Not JSON, treat as binary
        if (deviceId) {
          wsBuffer = Buffer.concat([wsBuffer, Buffer.from(msg)]);
          processIncomingBuffer(wsBuffer, 'ws', deviceId);
        }
      }
    });
    ws.on('close', () => {
      if (deviceId) {
        wsDeviceMap.delete(deviceId);
        ioRef.emit('device-status', { online: false, via: 'ws', deviceId, status: 'ws_disconnected', timestamp: new Date().toISOString() });
      }
    });
    ws.on('error', (err) => {
      if (deviceId) ioRef.emit('device-error', `ws-error: ${err.message}`);
    });
  });
}

function sendPacketToDevice(packet, deviceId) {
  // Send packet to selected deviceId over WebSocket
  console.log(`[DEBUG] Attempting to send to deviceId: '${deviceId}'. wsDeviceMap keys:`, Array.from(wsDeviceMap.keys()));
  console.log(`[DEBUG] Packet bytes:`, Array.from(packet).map(b => b.toString(16).padStart(2, '0')).join(' '));
  const entry = wsDeviceMap.get(deviceId);
  let conn = entry && entry.conn ? entry.conn : entry;
  if (conn && conn.readyState === WebSocket.OPEN) {
    conn.send(packet, { binary: true });
    return { sent: true, via: 'ws', deviceId };
  }
  return { sent: false, via: 'ws', deviceId, error: 'Device not connected' };
}

function processIncomingBuffer(buffer, source, packetDeviceId) {
  // Parse complete packets; prefer new 2-byte length, fallback to legacy 1-byte.
  let offset = 0;
  while (offset + 6 <= buffer.length) {
    if (buffer[offset] !== PKT_HEADER) { offset++; continue; }
    const cmd = buffer[offset + 1];
    let consumed = 0;

    // Try new format
    const lenLE = buffer.readUInt16LE(offset + 2);
    const totalNew = 1 + 1 + 2 + lenLE + 1 + 1;
    if (offset + totalNew <= buffer.length) {
      const payloadStart = offset + 4;
      const payloadEnd = payloadStart + lenLE;
      const checksumIdx = payloadEnd;
      const endIdx = payloadEnd + 1;
      const end = buffer[endIdx];
      // XOR checksum including start byte (new) or excluding (legacy)
      let chkNew = 0; for (let i = 0; i < 4 + lenLE; i++) chkNew ^= buffer[offset + i];
      let chkLegacy = 0; for (let i = 1; i < 4 + lenLE; i++) chkLegacy ^= buffer[offset + i];
      const checksum = buffer[checksumIdx];
      if (end === PKT_END && (checksum === chkNew || checksum === chkLegacy)) {
        const payload = buffer.slice(payloadStart, payloadEnd);
        handlePacket({ cmd, payload, len: lenLE, source, deviceId: packetDeviceId });
        consumed = totalNew;
      }
    }
    if (consumed === 0) {
      // Legacy format
      const len1 = buffer[offset + 2];
      const totalOld = 1 + 1 + 1 + len1 + 1 + 1;
      if (offset + totalOld > buffer.length) break; // incomplete
      const payloadStart = offset + 3;
      const payloadEnd = payloadStart + len1;
      const checksumIdx = payloadEnd;
      const end = buffer[payloadEnd + 1];
      let chk = 0; for (let i = 0; i < 3 + len1; ++i) chk ^= buffer[offset + i];
      if (end === PKT_END && chk === buffer[checksumIdx]) {
        const payload = buffer.slice(payloadStart, payloadEnd);
        handlePacket({ cmd, payload, len: len1, source, deviceId: packetDeviceId });
        consumed = totalOld;
      } else {
        offset++;
        continue;
      }
    }
    offset += consumed;
  }
  // Trim processed bytes
  if (source === 'serial') {
    serialBuffer = buffer.slice(offset);
  } else if (source === 'ws') {
    wsBuffer = buffer.slice(offset);
  } else if (source === 'tcp') {
    tcpBuffer = buffer.slice(offset);
  } else if (source === 'udp') {
    udpBuffer = buffer.slice(offset);
  }
}

async function handlePacket({ cmd, payload, len, source, deviceId: packetDeviceId }) {
      // Only log device heartbeat in TestLog
      if (cmd === CMD_DEVICE_ONLINE) {
        const heartbeatDeviceId = payload.toString('hex');
        console.log(`[DEBUG] Heartbeat packet received. cmd=${cmd}, payload=${heartbeatDeviceId}, source=${source}, packetDeviceId=${packetDeviceId}`);
        TestLog.create({
          deviceId: heartbeatDeviceId,
          action: 'Device Heartbeat',
          parameters: { payload: heartbeatDeviceId, source },
          timestamp: new Date(),
        })
        .catch(e => {
          // Silently ignore foreign key errors for unregistered devices
          if (e.code === 'ER_NO_REFERENCED_ROW_2') {
            console.log(`[Heartbeat] Device '${heartbeatDeviceId}' not registered in database (heartbeat ignored for logging)`);
          } else {
            console.error('❌ Failed to log heartbeat to TestLog:', e.message, {
              deviceId: heartbeatDeviceId,
              errorCode: e.code,
              errorNumber: e.errno
            });
          }
        });

        // Register device connection on heartbeat from any source
        const alreadyPresent = wsDeviceMap.has(heartbeatDeviceId);
        console.log(`[DEBUG] wsDeviceMap.has(${heartbeatDeviceId}) = ${alreadyPresent}`);
        if (alreadyPresent) {
          console.warn(`[RE-REGISTER] DeviceId '${heartbeatDeviceId}' is already present in wsDeviceMap. Replacing old connection.`);
          ioRef.emit('device-status', { online: true, via: source, deviceId: heartbeatDeviceId, status: `${source}_re-registered`, timestamp: new Date().toISOString() });
        }
        // For ws, prefer the existing stored conn for packetDeviceId; otherwise store the packetDeviceId
        let conn = packetDeviceId;
        if (source === 'ws') {
          const prev = wsDeviceMap.get(packetDeviceId);
          conn = (prev && prev.conn) ? prev.conn : packetDeviceId;
        }
        // If there was a previous entry for this heartbeatDeviceId, terminate previous conn if it's a different WS
        try {
          const prevEntry = wsDeviceMap.get(heartbeatDeviceId);
          if (prevEntry && prevEntry.conn && prevEntry.conn !== conn && typeof prevEntry.conn.terminate === 'function') {
            try { prevEntry.conn.terminate(); } catch (e) { /* ignore */ }
          }
        } catch (e) {}
        wsDeviceMap.set(heartbeatDeviceId, { conn, lastHeartbeat: Date.now(), source });
        console.log(`[DEBUG] Registered deviceId: '${heartbeatDeviceId}' from source '${source}'. wsDeviceMap keys:`, Array.from(wsDeviceMap.keys()));
      }
  // Emit high-level events to frontend
  switch (cmd) {
    case CMD_DEVICE_ONLINE:
      // ...existing code...

      // DEBUG: Log all incoming binary packets from STM32/ESP32
      function debugLogIncomingPacket(cmd, payload) {
        console.log(`[DEBUG] Incoming packet: CMD=0x${cmd.toString(16).padStart(2, '0').toUpperCase()}, PayloadLen=${payload.length}, Raw=${payload.toString('hex')}`);
      }
      const heartbeatData = {
        online: true, 
        payload: payload.toString('hex'),
        deviceId: payload.toString('hex'),
        timestamp: new Date().toISOString(),
        source: source,
        status: 'heartbeat_received',
        message: 'Device heartbeat - ready for commands'
      };
      console.log('[DEBUG] Emitting device-status (heartbeat):', heartbeatData);
      ioRef.emit('device-status', heartbeatData);
      ioRef.emit('device-data', { 
        type: 'heartbeat',
        cmd: cmd,
        payload: payload.toString('hex'),
        deviceId: payload.toString('hex'),
        timestamp: new Date().toISOString(),
        status: 'heartbeat_received'
      });
      break;
    case CMD_DEVICE_IS_READY:
      // ...existing code...
      const readyData = {
        ready: true, 
        payload: payload.toString('hex'),
        deviceId: payload.toString('hex'),
        timestamp: new Date().toISOString(),
        source: source,
        status: 'device_ready',
        message: 'Device ready for next command'
      };
      ioRef.emit('device-ready', readyData);
      ioRef.emit('device-status', {
        online: true,
        ready: true,
        payload: payload.toString('hex'),
        deviceId: payload.toString('hex'),
        timestamp: new Date().toISOString(),
        source: source,
        status: 'device_ready',
        message: 'Device ready for next command'
      });
      break;
    case CMD_DATA_ACK: {
      let status = 0; let message = '';
      try {
        if (payload.length >= 1) {
          status = payload.readUInt8(0);
          const msgBytes = payload.slice(1, Math.min(payload.length, 1 + 32));
          message = msgBytes.toString('ascii').replace(/\u0000+$/, '');
        }
      } catch {}
      const ackObj = { ack: status === 0, status, message, raw: payload.toString('hex'), timestamp: new Date().toISOString() };
      ioRef.emit('device-ack', ackObj);
      internalEvents.emit('device-ack', ackObj); // Also emit to internal EventEmitter
      // Optional: log to history
      try { TestLog.create({ deviceId: packetDeviceId || 'unknown', action: 'Data ACK', parameters: ackObj, timestamp: new Date() }).catch((e)=>{ console.error('❌ Failed to log Data ACK:', e.message, { deviceId: packetDeviceId, errorCode: e.code }); });} catch {}
      break;
    }
    case CMD_DEVICE_SETTINGS: {
      // Debug log for payload length and element count
      console.log('[DeviceSettings] Raw payload:', payload.toString('hex'), 'Length:', payload.length);
      let pos = 0;
      try {
        const freefall = payload.readInt16LE(pos); pos += 2;
        const hptf = payload.readInt16LE(pos); pos += 2;
        const feedback_enabled = payload.readUInt8(pos); pos += 1;
        const feedback_tolerance = payload.readUInt8(pos) / 1000.0; pos += 1;
        const harmonic_val = payload.readUInt8(pos); pos += 1;
        const harmonic = harmonic_val === 1 ? 'HALF' : (harmonic_val === 2 ? 'QUARTER' : 'FULL');
        const duration_ms = payload.readUInt16LE(pos); pos += 2;
        const element_count = payload.readUInt8(pos); pos += 1;
        console.log('[DeviceSettings] Parsed element_count:', element_count, 'pos after header:', pos);
        const elements = [];
        for (let i = 0; i < element_count; i++) {
          if (pos + 11 > payload.length) {
            console.error(`[DeviceSettings] Malformed payload: not enough bytes for element ${i+1} (pos=${pos}, payload.length=${payload.length})`);
            break;
          }
          const symbol = payload.slice(pos, pos + 3).toString('ascii').replace(/\0+$/, ''); pos += 3;
          const vout_base = payload.readFloatLE(pos); pos += 4;
          const freq = payload.readUInt32LE(pos); pos += 4;
          elements.push({ symbol, vout_base, freq });
        }
        ioRef.emit('device-settings', {
          freefall,
          hptf,
          feedback_enabled: !!feedback_enabled,
          feedback_tolerance,
          harmonic,
          duration_ms,
          element_count,
          elements,
          raw: payload.toString('hex'),
          timestamp: new Date().toISOString(),
          source,
        });
        // Also emit to internal EventEmitter for backend controllers
        internalEvents.emit('device-settings', {
          freefall,
          hptf,
          feedback_enabled: !!feedback_enabled,
          feedback_tolerance,
          harmonic,
          duration_ms,
          element_count,
          elements,
          raw: payload.toString('hex'),
          timestamp: new Date().toISOString(),
          source,
        });
      } catch (err) {
        console.error('[DeviceSettings] Error parsing device settings payload:', err, 'Payload:', payload.toString('hex'));
        ioRef.emit('device-settings', {
          error: 'Malformed device settings payload',
          raw: payload.toString('hex'),
          timestamp: new Date().toISOString(),
          source,
        });
      }
      break;
    }
    case CMD_FEEDBACK_INFO: {
      debugLogIncomingPacket(CMD_FEEDBACK_INFO, payload);
      console.log('[FeedbackInfo] Raw payload:', payload.toString('hex'), 'Length:', payload.length);
      // Parse feedback info payload as per STM32 structure
      try {
        // Accept payloads >= 47 bytes; parse first 47 (baseline), keep the rest as extra
        if (payload.length < 47) {
          throw new Error(`Feedback info payload too short: ${payload.length} < 47`);
        }
        let pos = 0;
        let feedback_enabled, feedback_tolerance, correction_factor, max_iterations, settle_delay, total_corrections, successful_corrections, failed_corrections, total_iterations, avg_error_before, avg_error_after, adc_vref, adc_res, dac_res, last_target_voltage, success_rate_percent;
        try {
          feedback_enabled = payload.readUInt8(pos); pos += 1;
          feedback_tolerance = payload.readFloatLE(pos); pos += 4;
          correction_factor = payload.readUInt8(pos) / 100.0; pos += 1;
          max_iterations = payload.readUInt8(pos); pos += 1;
          settle_delay = payload.readUInt16LE(pos); pos += 2;
          total_corrections = payload.readUInt32LE(pos); pos += 4;
          successful_corrections = payload.readUInt32LE(pos); pos += 4;
          failed_corrections = payload.readUInt32LE(pos); pos += 4;
          total_iterations = payload.readUInt32LE(pos); pos += 4;
          avg_error_before = payload.readFloatLE(pos); pos += 4;
          avg_error_after = payload.readFloatLE(pos); pos += 4;
          adc_vref = payload.readFloatLE(pos); pos += 4;
          adc_res = payload.readUInt16LE(pos); pos += 2;
          dac_res = payload.readUInt16LE(pos); pos += 2;
          last_target_voltage = payload.readFloatLE(pos); pos += 4;
          success_rate_percent = payload.readUInt16LE(pos) / 100.0; pos += 2;
        } catch (parseErr) {
          console.error('[FeedbackInfo] Error parsing fields at pos', pos, parseErr);
          throw parseErr;
        }
        const extra = payload.length > 47 ? payload.slice(47) : Buffer.alloc(0);
        // Parse combined per-element results if present after the 47-byte summary
        let last_iteration = undefined;
        if (extra.length >= 1) {
          try {
            let p = 0;
            const count = extra.readUInt8(p); p += 1;
            const maxCount = Math.min(count, 64);
            const perSize = 2 + 4 + 4 + 2 + 1 + 1; // symbol(2) + target f32 + achieved f32 + dac u16 + iterations u8 + converged u8
            const needed = p + maxCount * perSize;
            if (extra.length >= needed) {
              const elements = [];
              for (let i = 0; i < maxCount; i++) {
                const c0 = extra[p];
                const c1 = extra[p + 1];
                const symbol = String.fromCharCode(c0 & 0x7F, c1 & 0x7F).trim();
                p += 2;
                const target_voltage_final = extra.readFloatLE(p); p += 4;
                const achieved_voltage_final = extra.readFloatLE(p); p += 4;
                const dac_value = extra.readUInt16LE(p); p += 2;
                const iterations = extra.readUInt8(p); p += 1;
                const converged = !!extra.readUInt8(p); p += 1;
                elements.push({ symbol, target_voltage_final, achieved_voltage_final, dac_value, iterations, converged });
              }
              const parsed_count = maxCount;
              const truncated = count > parsed_count;
              last_iteration = { element_count: parsed_count, requested_count: count, truncated, elements };
            } else {
              console.warn(`[FeedbackInfo] Extra payload too short for ${maxCount} elements. extraLen=${extra.length}, needed=${needed}`);
            }
          } catch (e) {
            console.warn('[FeedbackInfo] Failed parsing per-element combined section:', e);
          }
        }
        const parsed = {
          feedback_enabled: !!feedback_enabled,
          feedback_tolerance,
          correction_factor,
          max_iterations,
          settle_delay,
          total_corrections,
          successful_corrections,
          failed_corrections,
          total_iterations,
          avg_error_before,
          avg_error_after,
          adc_vref,
          adc_res,
          dac_res,
          last_target_voltage,
          success_rate_percent,
          raw: payload.toString('hex'),
          extraHex: extra.length ? extra.toString('hex') : undefined,
          extraLen: extra.length || 0,
          last_iteration,
          timestamp: new Date().toISOString(),
          source,
        };
        console.log('[FeedbackInfo] Parsed:', parsed);
        ioRef.emit('feedback-info', parsed);
        ioRef.emit('device-feedback', parsed); // NEW: emit as 'device-feedback' for new frontend
  // Save feedback to MySQL
        try {
          const DeviceFeedback = require('../models/DeviceFeedback');
          // Use the registered WebSocket deviceId if available, else fallback to payload extraction
          let deviceId = packetDeviceId;
          if (!deviceId && payload && payload.length >= 6) {
            deviceId = payload.slice(0, 6).toString('hex');
          }
          deviceId = deviceId || 'unknown';
          console.log(`[FEEDBACK LOGGING] Ensuring registered_devices entry for deviceId: '${deviceId}' (source: ${source})`);
          try {
            // Upsert a minimal registered device row so foreign key constraints won't fail
            const RegisteredDevice = require('../models/RegisteredDevice');
            await RegisteredDevice.create({ deviceId, customName: `Auto-${deviceId}`, latitude: null, longitude: null });
          } catch (upsertErr) {
            console.warn('[FEEDBACK LOGGING] Failed to upsert registered device (non-fatal):', upsertErr);
          }
          console.log(`[FEEDBACK LOGGING] Logging feedback for deviceId: '${deviceId}'`);
          try {
            await DeviceFeedback.create({
              deviceId: deviceId,
              feedback: parsed,
              receivedAt: new Date()
            });
          } catch (dfErr) {
            console.error('[FEEDBACK LOGGING] DeviceFeedback.create failed:', dfErr);
          }
          // Also log to history_logs as 'Device Feedback' for online status
          const TestLog = require('../models/HistoryLog');
          TestLog.create({
            deviceId: deviceId,
            action: 'Device Feedback',
            parameters: parsed,
            timestamp: new Date(),
          })
          .then((id) => {
            console.log(`[FEEDBACK LOGGING] Successfully logged Device Feedback to history_logs for deviceId: '${deviceId}', logId: ${id}`);
          })
          .catch(e => {
            console.error('❌ Failed to log feedback to TestLog:', e.message, {
              deviceId,
              errorCode: e.code,
              errorNumber: e.errno
            });
          });
        } catch (err) {
          console.error('Failed to save device feedback:', err);
        }
      } catch (err) {
        console.error('[FeedbackInfo] Error parsing feedback-info payload:', err, 'Payload:', payload.toString('hex'), 'Length:', payload.length);
        ioRef.emit('feedback-info', {
          error: 'Malformed feedback-info payload',
          raw: payload.toString('hex'),
          timestamp: new Date().toISOString(),
          source,
        });
      }
      break;
    }
    case CMD_ADC_DATA:
      // Parse payload as array of 16-bit unsigned integers (little-endian)
      const adcValues = [];
      for (let i = 0; i + 1 < payload.length; i += 2) {
        adcValues.push(payload.readUInt16LE(i));
      }
      ioRef.emit('adc-data', {
        cmd,
        raw: payload.toString('hex'),
        values: adcValues,
        timestamp: new Date().toISOString(),
        source,
      });
      break;
    case CMD_STAT_DATA:
      ioRef.emit('stat-data', {
        cmd,
        raw: payload.toString('hex'),
        timestamp: new Date().toISOString(),
        source,
        // TODO: parse actual statistics from payload
      });
      break;
    default:
      ioRef.emit('device-data', { 
        cmd, 
        payload: payload.toString('hex'),
        timestamp: new Date().toISOString(),
        source: source
      });
      break;
  }
}

function buildPacket(cmd, payload, { useLegacyChecksum = false } = {}) {
  const len = payload ? payload.length : 0;
  const buf = Buffer.alloc(1 + 1 + 2 + len + 1 + 1);
  let o = 0;
  buf[o++] = PKT_HEADER;
  buf[o++] = cmd & 0xFF;
  buf.writeUInt16LE(len, o); o += 2;
  if (payload && len > 0) { payload.copy(buf, o); o += len; }
  // XOR checksum over (START? + CMD + LEN(2) + payload)
  let chk = 0;
  const startIdx = useLegacyChecksum ? 1 : 0;
  for (let i = startIdx; i < o; i++) chk ^= buf[i];
  buf[o++] = chk & 0xFF;
  buf[o++] = PKT_END;
  return buf;
}

async function getDeviceStatusFromSTM32(preferredTransport) {
  // Send CMD_GET_DEVICE_READY and wait for CMD_DEVICE_IS_READY
  return new Promise((resolve, reject) => {
    const packet = buildPacket(CMD_GET_DEVICE_READY);
    let resolved = false;
    const handler = data => {
      if (data.ready) {
        resolved = true;
        ioRef.off('device-ready', handler);
        resolve({ status: 'ready', payload: data.payload });
      }
    };
    ioRef.on('device-ready', handler);
    sendPacket(packet, preferredTransport);
    setTimeout(() => {
      if (!resolved) {
        ioRef.off('device-ready', handler);
        reject(new Error('Timeout waiting for device ready'));
      }
    }, 2000);
  });
}

async function sendCommandToSTM32(cmd, payload, preferredTransport, deviceId) {
  // Always send a get device ready packet immediately before every command
  const readyPacket = buildPacket(CMD_GET_DEVICE_READY);
  console.log(`[SEND] DeviceReady (pre-command): ${readyPacket.toString('hex')} via ${preferredTransport || 'auto'}`);
  const readyResult = sendPacket(readyPacket, preferredTransport, arguments[3]);
  console.log(`[SEND] DeviceReady (pre-command) sent via ${readyResult.via || 'unknown'}: ${readyResult.sent ? 'OK' : 'FAIL'} (${readyResult.error || ''})`);
  // Now send the actual command packet
  const packet = buildPacket(cmd, payload);
  console.log(`[SEND] Command: CMD=0x${cmd.toString(16).padStart(2, '0')} Payload=${payload ? payload.toString('hex') : ''} via ${preferredTransport || 'auto'}`);
  const result = sendPacket(packet, preferredTransport, arguments[3]);
  console.log(`[SEND] Command sent via ${result.via || 'unknown'}: ${result.sent ? 'OK' : 'FAIL'} (${result.error || ''})`);
  return result;
}

function sendPacket(packet, preferredTransport, deviceId) {
  const pref = normalizeTransportName(preferredTransport);
  const mode = pref || transportMode;

  // Forced modes: try only the selected transport
  if (mode === 'wifi') {
    if (deviceId) {
      return sendPacketToDevice(packet, deviceId);
    }
    return { sent: false, error: 'No deviceId specified for WiFi/WebSocket' };
  }
  if (mode === 'uart') {
    if (isSerialReady()) { serialPort.write(packet); return { sent: true, via: 'serial' }; }
    return { sent: false, error: 'UART/Serial not connected' };
  }
  // TCP removed
  if (mode === 'bluetooth') {
    if (isBLEReady()) {
      bleCharacteristic.write(packet, false, (err) => {
        if (err) ioRef.emit('device-error', 'BLE write error: ' + err.message);
      });
      return { sent: true, via: 'bluetooth' };
    }
    return { sent: false, error: 'Bluetooth not connected' };
  }

  // Auto mode: prefer WS -> Serial -> BLE
  if (deviceId) {
    return sendPacketToDevice(packet, deviceId);
  }
  // TCP removed
  if (isSerialReady()) { serialPort.write(packet); return { sent: true, via: 'serial' }; }
  if (isBLEReady()) {
    bleCharacteristic.write(packet, false, (err) => {
      if (err) ioRef.emit('device-error', 'BLE write error: ' + err.message);
    });
    return { sent: true, via: 'bluetooth' };
  }
  return { sent: false, error: 'No connection to STM32/ESP32/BLE' };
}

function getTransportStatus() {
  return {
    ws: {
      connected: !!(wsClient && wsClient.readyState === WebSocket.OPEN),
      readyState: wsClient ? wsClient.readyState : undefined,
      lastPongAt: wsLastPongAt || undefined
    },
  // TCP removed
    serial: {
      connected: !!(serialPort && serialPort.isOpen)
    },
    bluetooth: {
      connected: bleStatus.connected,
      scanning: bleStatus.scanning,
      error: bleStatus.error
    }
  };
}

// Function to manually request device ready status
async function requestDeviceReady(preferredTransport, deviceId) {
  const packet = buildPacket(CMD_GET_DEVICE_READY);
  sendPacket(packet, preferredTransport, deviceId);
  
  return new Promise((resolve, reject) => {
    let resolved = false;
    const handler = data => {
      if (data.ready) {
        resolved = true;
        ioRef.off('device-ready', handler);
        resolve({ status: 'ready', payload: data.payload, timestamp: data.timestamp });
      }
    };
    if (!ioRef || typeof ioRef.on !== 'function') {
      return reject(new Error('IO not initialized'));
    }
    ioRef.on('device-ready', handler);
    
    // Timeout after 3 seconds
    setTimeout(() => {
      if (!resolved) {
        ioRef.off('device-ready', handler);
        reject(new Error('Device ready request timeout'));
      }
    }, 3000);
  });
}

function setTransportMode(mode) {
  const normalized = normalizeTransportName(mode);
  if (!normalized) {
    throw new Error('Invalid transport mode');
  }
  transportMode = normalized;
  ioRef && ioRef.emit('device-status', {
    status: 'transport_mode_changed',
    transportMode: transportMode,
    timestamp: new Date().toISOString()
  });
  return transportMode;
}

function getTransportMode() {
  return transportMode;
}


function processFeedbackBuffer(buffer, emitEvent) {
  while (buffer.length >= FEEDBACK_INFO_PACKET_LEN) {
    if (buffer[0] !== PKT_HEADER) { buffer = buffer.slice(1); continue; }
    if (buffer[1] !== FEEDBACK_INFO_CMD) { buffer = buffer.slice(1); continue; }
    const len = buffer.readUInt16LE(2);
    const totalLen = 1 + 1 + 2 + len + 1 + 1;
    if (buffer.length < totalLen) { break; }
    if (buffer[totalLen - 1] !== PKT_END) { buffer = buffer.slice(1); continue; }
    // Dual checksum support
    let chkNew = 0; for (let i = 0; i < totalLen - 2; i++) chkNew ^= buffer[i];
  let chkLegacy = 0; for (let i = 1; i < totalLen - 2; i++) chkLegacy ^= buffer[i];
    const chkByte = buffer[totalLen - 2];
    if (chkByte !== chkNew && chkByte !== chkLegacy) { buffer = buffer.slice(1); continue; }
    const payload = buffer.slice(4, 4 + len);
    emitEvent(payload);
    buffer = buffer.slice(totalLen);
  }
  return buffer;
}
const dgram = require('dgram');
// Top-level serial and WS data handlers are managed in setup modules to avoid duplicates.

// Setter to allow setupSerial.js to inject the serial port instance used for outbound writes
function setSerialPort(port) {
  serialPort = port;
}

// --- BLE API for controller ---
async function getBLEDevices() {
  if (!noble) throw new Error('BLE not available');
  return new Promise((resolve, reject) => {
    const found = [];
    function onDiscover(peripheral) {
      found.push({
        id: peripheral.id,
        name: peripheral.advertisement && peripheral.advertisement.localName,
        address: peripheral.address,
        rssi: peripheral.rssi
      });
    }
    noble.on('discover', onDiscover);
    noble.startScanning([], true, err => {
      if (err) {
        noble.removeListener('discover', onDiscover);
        return reject(err);
      }
      setTimeout(() => {
        noble.stopScanning();
        noble.removeListener('discover', onDiscover);
        resolve(found);
      }, 3000);
    });
  });
}

async function connectToBLEDevice(id) {
  if (!noble) throw new Error('BLE not available');
  return new Promise((resolve, reject) => {
    noble.startScanning();
    function onDiscover(peripheral) {
      if (peripheral.id === id) {
        noble.stopScanning();
        noble.removeListener('discover', onDiscover);
        peripheral.connect(err => {
          if (err) return reject(err);
          blePeripheral = peripheral;
          bleConnected = true;
          resolve({ id: peripheral.id, name: peripheral.advertisement.localName, address: peripheral.address });
        });
      }
    }
    noble.on('discover', onDiscover);
    setTimeout(() => {
      noble.stopScanning();
      noble.removeListener('discover', onDiscover);
      reject(new Error('Device not found'));
    }, 5000);
  });
}

async function disconnectBLEDevice(id) {
  if (blePeripheral && blePeripheral.id === id) {
    return new Promise((resolve, reject) => {
      blePeripheral.disconnect(err => {
        if (err) return reject(err);
        blePeripheral = null;
        bleConnected = false;
        resolve();
      });
    });
  }
  return;
}

async function getBLEStatusInfo() {
  return bleStatus;
}

// Heartbeat cleanup: prune devices that haven't sent a heartbeat recently
const HEARTBEAT_TTL_MS = parseInt(process.env.HEARTBEAT_TTL_MS || '60000', 10); // default 60s
const HEARTBEAT_CLEANUP_MS = parseInt(process.env.HEARTBEAT_CLEANUP_MS || '30000', 10); // default 30s
setInterval(() => {
  try {
    const now = Date.now();
    for (const [deviceId, entry] of wsDeviceMap.entries()) {
      if (!entry || !entry.lastHeartbeat) continue;
      if (now - entry.lastHeartbeat > HEARTBEAT_TTL_MS) {
        wsDeviceMap.delete(deviceId);
        console.log(`[CLEANUP] Pruned stale device '${deviceId}' (lastHeartbeat=${new Date(entry.lastHeartbeat).toISOString()})`);
        if (ioRef) ioRef.emit('device-status', { online: false, deviceId, status: 'heartbeat_timed_out', timestamp: new Date().toISOString() });
        if (entry.conn && typeof entry.conn.terminate === 'function') {
          try { entry.conn.terminate(); } catch (e) { /* ignore */ }
        }
      }
    }
  } catch (e) {
    console.error('[CLEANUP] Heartbeat cleanup error:', e && e.message ? e.message : e);
  }
}, HEARTBEAT_CLEANUP_MS);

module.exports = {
  setupWS,
  // TCP/UDP setup exported elsewhere; removed here to avoid undefined references
  // setupBLE, // Bluetooth disabled
  getDeviceStatusFromSTM32,
  sendCommandToSTM32,
  requestDeviceReady,
  buildPacket,
  sendPacket,
  sendPacketToDevice,
  wsDeviceMap,
  getOnlineDeviceIds: () => Array.from(wsDeviceMap.keys()),
  getTransportStatus,
  setTransportMode,
  getTransportMode,
  getDeviceSettingsFromSTM32,
  getFeedbackInfoFromSTM32,
  processFeedbackBuffer,
  setSerialPort,
  internalEvents, // Export internal event emitter for backend controllers
  CMD_GET_DEVICE_READY,
  CMD_SEND_SW_PARAMETERS,
  CMD_SET_DEVICE_SETTINGS,
  CMD_GET_DEVICE_SETTINGS,
  // Feedback/ADC/statistics protocol
  CMD_GET_FEEDBACK_INFO,
  CMD_FEEDBACK_INFO,
  CMD_GET_ADC,
  CMD_ADC_DATA,
  CMD_GET_STAT,
  CMD_STAT_DATA,
  // BLE API
  getBLEDevices,
  connectToBLEDevice,
  disconnectBLEDevice,
  getBLEStatusInfo
};
