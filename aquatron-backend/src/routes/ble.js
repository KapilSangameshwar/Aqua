const express = require('express');
const router = express.Router();
const { scanBLEDevices, connectBLEDevice, disconnectBLEDevice, getBLEStatus } = require('../controllers/bleController');

// Scan for BLE devices
router.get('/scan', scanBLEDevices);
// Connect to a BLE device
router.post('/connect', connectBLEDevice);
// Disconnect from BLE device
router.post('/disconnect', disconnectBLEDevice);
// Get BLE status
router.get('/status', getBLEStatus);

module.exports = router;
