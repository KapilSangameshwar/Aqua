const express = require('express');
const router = express.Router();
const { authenticate, authorize } = require('../middleware/auth');
// Set Vout Table for device
router.post('/vout-table', authenticate, authorize(['superadmin', 'admin', 'user']), require('../controllers/deviceController').setVoutTable);
const {
  sendDebugCommand,
  getDeviceStatus,
  sendDeviceCommand,
  getDeviceSettings,
  setDeviceSettings,
  sendSWParameters,
  requestDeviceReady,
  sendDebugPacket,
  getTransportMode,
  setTransportMode,
  getFeedbackInfo,
  getADCData,
  getStatistics
} = require('../controllers/deviceController');
// const { getTransportStatus } = require('../services/deviceComm');

// Get all registered devices (legacy route, use /devices/registered instead)
// router.get('/registered', authenticate, authorize(['superadmin', 'admin']), require('../controllers/registeredDeviceController').getRegisteredDevices);
// Register a device (deviceId, customName) (legacy route, use /devices/register instead)
// router.post('/register', authenticate, authorize(['superadmin', 'admin']), require('../controllers/registeredDeviceController').registerDevice);
const { getTransportStatus } = require('../services/deviceComm');
// Feedback/ADC/statistics endpoints
router.get('/feedback-info', authenticate, authorize(['superadmin', 'admin', 'user']), getFeedbackInfo);
router.get('/adc-data', authenticate, authorize(['superadmin', 'admin', 'user']), getADCData);
router.get('/statistics', authenticate, authorize(['superadmin', 'admin', 'user']), getStatistics);

// Get device status (heartbeat/ready)
router.get('/status', authenticate, authorize(['superadmin', 'admin', 'user']), getDeviceStatus);
// Send a raw command (cmd, elements, settings)
router.post('/command', authenticate, authorize(['superadmin', 'admin', 'user']), sendDeviceCommand);
// Get device settings
router.get('/settings', authenticate, authorize(['superadmin', 'admin', 'user']), getDeviceSettings);
// Set device settings
router.post('/settings', authenticate, authorize(['superadmin', 'admin', 'user']), (req, res, next) => {
  if (req.user && req.user.username === 'testuser') {
    return res.status(403).json({ message: 'testuser is not allowed to modify settings.' });
  }
  // Continue to the original handler
  setDeviceSettings(req, res, next);
});

// Send software parameters (elements)
router.post('/sw-parameters', authenticate, authorize(['superadmin', 'admin', 'user']), (req, res, next) => {
  console.log('🔍 ROUTE: /sw-parameters hit');
  console.log('🔍 Request body:', req.body);
  console.log('🔍 User:', req.user);
  console.log('🔍 Calling sendSWParameters controller...');
  sendSWParameters(req, res, next);
});

// Request device ready status
router.post('/ready', authenticate, authorize(['superadmin', 'admin', 'user']), requestDeviceReady);

// Debug panel - send custom packets (superadmin only)
router.post('/debug', authenticate, authorize(['superadmin']), sendDebugPacket);

// Transport status (ws/tcp/serial)
router.get('/transport-status', authenticate, authorize(['superadmin', 'admin', 'user']), (req, res) => {
  res.json(getTransportStatus());
});

// Transport mode (auto | wifi | uart | tcp)
router.get('/transport-mode', authenticate, authorize(['superadmin', 'admin', 'user']), getTransportMode);
router.post('/transport-mode', authenticate, authorize(['superadmin', 'admin', 'user']), setTransportMode);


// Registered device management
const registeredDeviceController = require('../controllers/registeredDeviceController');
router.get('/devices/registered', authenticate, authorize(['superadmin', 'admin', 'user']), registeredDeviceController.getRegisteredDevices);
router.post('/devices/register', authenticate, authorize(['superadmin', 'admin', 'user']), registeredDeviceController.registerDevice);
router.put('/devices/register/:id', authenticate, authorize(['superadmin', 'admin', 'user']), registeredDeviceController.updateRegisteredDevice);
router.delete('/devices/register/:id', authenticate, authorize(['superadmin', 'admin', 'user']), registeredDeviceController.deleteRegisteredDevice);
router.get('/devices/online', authenticate, authorize(['superadmin', 'admin', 'user']), registeredDeviceController.getOnlineDevices);

module.exports = router;
