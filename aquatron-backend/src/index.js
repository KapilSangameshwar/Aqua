require('dotenv').config();
console.log('Loaded MySQL password:', process.env.MYSQL_PASSWORD);
console.log('Loaded MySQL password:', process.env.MYSQL_PASSWORD);
const path = require('path');
const express = require('express');
const http = require('http');
const cors = require('cors');
const cookieParser = require('cookie-parser');
// const mongoose = require('mongoose');
const { Server } = require('socket.io');
const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/user');
const deviceRoutes = require('./routes/device');
const commandRoutes = require('./routes/command');
const testLogRoutes = require('./routes/testLogRoutes');
const historyRoutes = require('./routes/historyroutes');
const bleRoutes = require('./routes/ble');
// Import runtime comm setup pieces
const { setupWS, setupTCP, setupUDP } = require('./services/deviceComm');
const { setupSerial } = require('./services/setupSerial');
const { errorHandler } = require('./middleware/errorHandler');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

// OTA Device Management
// ...existing code...
const fs = require('fs');
const FIRMWARE_DIR = path.join(__dirname, '../firmware');
if (!fs.existsSync(FIRMWARE_DIR)) {
  fs.mkdirSync(FIRMWARE_DIR, { recursive: true });
}
const connectedDevices = new Map();

// Device registration via WebSocket (for OTA)
io.on('connection', (socket) => {
  socket.on('register-device', (info) => {
    if (info.deviceId) {
      connectedDevices.set(info.deviceId, {
        socket,
        info,
        lastSeen: new Date(),
        remoteAddress: socket.handshake.address
      });
      console.log(`[OTA] Device registered: ${info.deviceId} (${info.firmwareVersion || 'unknown'})`);
      socket.emit('welcome', { message: 'Device registered successfully', timestamp: new Date().toISOString() });
    }
  });
  socket.on('ota-status', (msg) => {
    if (msg.deviceId) {
      console.log(`[OTA] Status from ${msg.deviceId}: ${msg.otaStatus} - ${msg.message}`);
      if (msg.progress !== undefined) {
        console.log(`[OTA] Progress: ${msg.progress}%`);
      }
    }
  });
  socket.on('disconnect', () => {
    for (let [deviceId, device] of connectedDevices) {
      if (device.socket === socket) {
        connectedDevices.delete(deviceId);
        console.log(`[OTA] Device disconnected: ${deviceId}`);
        break;
      }
    }
  });
});
// OTA REST API endpoints
app.get('/ota/devices', (req, res) => {
  const devices = Array.from(connectedDevices.values()).map(device => ({
    deviceId: device.info.deviceId,
    type: device.info.type,
    firmwareVersion: device.info.firmwareVersion,
    status: device.info.status,
    features: device.info.features,
    lastSeen: device.lastSeen,
    remoteAddress: device.remoteAddress
  }));
  res.json(devices);
});

app.post('/ota/update/:deviceId', express.json(), (req, res) => {
  const deviceId = req.params.deviceId;
  const { firmwareUrl, version } = req.body;
  const device = connectedDevices.get(deviceId);
  if (!device) {
    return res.status(404).json({ error: 'Device not found' });
  }
  const otaCommand = {
    command: 'ota_update',
    deviceId,
    firmwareUrl,
    version,
    timestamp: new Date().toISOString()
  };
  console.log(`[OTA] Sending OTA command to ${deviceId}:`, otaCommand);
  device.socket.emit('ota-command', otaCommand);
  res.json({ message: 'OTA update initiated', deviceId, firmwareUrl, version });
});

app.get('/ota/reboot/:deviceId', (req, res) => {
  const deviceId = req.params.deviceId;
  const device = connectedDevices.get(deviceId);
  if (!device) {
    return res.status(404).json({ error: 'Device not found' });
  }
  const rebootCommand = {
    command: 'reboot_stm32',
    deviceId,
    timestamp: new Date().toISOString()
  };
  console.log(`[OTA] Sending reboot command to ${deviceId}`);
  device.socket.emit('ota-command', rebootCommand);
  res.json({ message: 'Reboot command sent', deviceId });
});

app.get('/ota/status/:deviceId', (req, res) => {
  const deviceId = req.params.deviceId;
  const device = connectedDevices.get(deviceId);
  if (!device) {
    return res.status(404).json({ error: 'Device not found' });
  }
  const statusCommand = {
    command: 'get_status',
    deviceId,
    timestamp: new Date().toISOString()
  };
  device.socket.emit('ota-command', statusCommand);
  res.json({ message: 'Status request sent', deviceId });
});

app.post('/ota/upload-firmware', express.raw({ type: 'application/octet-stream', limit: '10mb' }), (req, res) => {
  const filename = req.query.filename || 'firmware.bin';
  const version = req.query.version || '1.0.0';
  const firmwarePath = path.join(FIRMWARE_DIR, filename);
  fs.writeFileSync(firmwarePath, req.body);
  // Create version info file
  const versionInfo = {
    filename,
    version,
    size: req.body.length,
    uploadTime: new Date().toISOString(),
    md5: require('crypto').createHash('md5').update(req.body).digest('hex')
  };
  fs.writeFileSync(
    path.join(FIRMWARE_DIR, filename + '.json'),
    JSON.stringify(versionInfo, null, 2)
  );
  const firmwareUrl = `${req.protocol}://${req.get('host')}/firmware/${filename}`;
  console.log(`[OTA] Firmware uploaded: ${filename} (${req.body.length} bytes)`);
  res.json({
    message: 'Firmware uploaded successfully',
    filename,
    version,
    size: req.body.length,
    url: firmwareUrl,
    md5: versionInfo.md5
  });
});

app.get('/ota/firmware-list', (req, res) => {
  try {
    const files = fs.readdirSync(FIRMWARE_DIR);
    const firmwareList = [];
    files.forEach(file => {
      if (file.endsWith('.bin')) {
        const infoFile = file + '.json';
        let info = { filename: file, version: 'unknown', size: 0 };
        if (files.includes(infoFile)) {
          try {
            info = JSON.parse(fs.readFileSync(path.join(FIRMWARE_DIR, infoFile)));
          } catch (e) {
            console.error('[OTA] Error reading info file:', e);
          }
        }
        info.url = `${req.protocol}://${req.get('host')}/firmware/${file}`;
        firmwareList.push(info);
      }
    });
    res.json(firmwareList);
  } catch (error) {
    res.status(500).json({ error: 'Failed to list firmware files' });
  }
});

// Serve firmware files
app.use('/firmware', express.static(FIRMWARE_DIR));

// Middleware
app.use(cors({
  origin: ['http://103.224.247.23:8081', 'http://localhost:8081', 'http://localhost:3000'],
  credentials: true
}));
app.use(express.json());
app.use(cookieParser());

// Add request logging middleware
app.use((req, res, next) => {
  console.log(`🔍 ${req.method} ${req.path} - ${new Date().toISOString()}`);
  console.log(`🔍 Headers:`, req.headers);
  if (req.body && Object.keys(req.body).length > 0) {
    console.log(`🔍 Body:`, req.body);
  }
  next();
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/device', deviceRoutes);
app.use('/api/commands', commandRoutes);
app.use('/api/testlogs', testLogRoutes);
app.use('/api/history', historyRoutes);
// Workaround for cached frontend with double /api path
app.use('/api/api/history', historyRoutes);
app.use('/api/api/users', userRoutes);
app.use('/api/api/device', deviceRoutes);
app.use('/api/ble', bleRoutes);

// Serve React frontend static files from /build
const frontendBuildPath = path.join(__dirname, '../../aquatronfrontend/build');
app.use(express.static(frontendBuildPath));

// For any route not handled by API, serve index.html (React SPA fallback)
app.get('*', (req, res) => {
  res.sendFile(path.join(frontendBuildPath, 'index.html'));
});

app.get('/api/debug/testlogs', async (req, res) => {
  try {
    const TestLog = require('./models/HistoryLog');
    const count = await TestLog.countDocuments();
    const latest = await TestLog.find().sort({ timestamp: -1 }).limit(5);
    res.json({
      totalCount: count,
      latestLogs: latest,
      message: 'Debug info for TestLog collection'
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Error handling
app.use(errorHandler);

// MongoDB connection removed for MySQL migration

// Device communication setup
const { SerialPort } = require('serialport');
let serialPortPath = process.env.SERIAL_PORT;
let serialBaud = process.env.SERIAL_BAUD;
if (serialBaud) {
  serialBaud = parseInt(String(serialBaud).replace(/\D/g, ''), 10) || 115200;
} else {
  serialBaud = 115200;
}
async function autoSetupSerial() {
  if (!serialPortPath) {
    // Try to auto-detect serial port
    try {
      const ports = await SerialPort.list();
      if (ports.length === 0) {
        console.warn('[SERIAL][AUTO] No serial ports found. Skipping serial setup.');
        return;
      }
      serialPortPath = ports[0].path;
      console.log(`[SERIAL][AUTO] No SERIAL_PORT in .env, using first available port: ${serialPortPath}`);
    } catch (err) {
      console.error('[SERIAL][AUTO] Failed to list serial ports:', err);
      return;
    }
  }
  setupSerial(io, serialPortPath, serialBaud);
}
autoSetupSerial();

setupWS(io, server);
if (typeof setupTCP === 'function') setupTCP(io, server);
if (typeof setupUDP === 'function') setupUDP(io, server);

app.set('io', io);

// Socket.io connection
io.on('connection', (socket) => {
  console.log('🔌 Client connected:', socket.id);
  
  // Log all incoming events
  socket.onAny((eventName, ...args) => {
    console.log(`🔌 Socket.IO Event: ${eventName}`, args);
  });
  
  socket.on('disconnect', () => console.log('🔌 Client disconnected:', socket.id));
});

// Add debug log for heartbeat packet
let lastHeartbeatDeviceId = null;

// Listen for device-status events to track last heartbeat deviceId
io.on('connection', (socket) => {
  socket.on('device-status', (status) => {
    if (status.online && status.deviceId) {
      lastHeartbeatDeviceId = status.deviceId;
      console.log(`[DEBUG] Heartbeat received from deviceId: ${status.deviceId}`);
    }
  });
});

// API endpoint to send test command to selected or last heartbeat device
app.post('/api/send-test-command', async (req, res) => {
  const { deviceId } = req.body;
  const targetDeviceId = deviceId || lastHeartbeatDeviceId;
  if (!targetDeviceId) {
    return res.status(400).json({ error: 'No deviceId specified or available' });
  }
  const TEST_COMMAND = 0x04;
  const TEST_PAYLOAD = Buffer.from([0xAA, 0xBB, 0xCC]);
  const result = await sendCommandToSTM32(TEST_COMMAND, TEST_PAYLOAD, 'wifi', targetDeviceId);
  res.json({ result });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, '0.0.0.0', () => console.log(`Server running on port ${PORT}`));