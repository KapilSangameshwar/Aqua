const { getBLEDevices, connectToBLEDevice, disconnectBLEDevice, getBLEStatusInfo } = require('../services/deviceComm');

// Scan for BLE devices
exports.scanBLEDevices = async (req, res) => {
  try {
    const devices = await getBLEDevices();
    res.json({ devices });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to scan BLE devices' });
  }
};

// Connect to a BLE device
exports.connectBLEDevice = async (req, res) => {
  const { id } = req.body;
  try {
    const deviceInfo = await connectToBLEDevice(id);
    res.json({ deviceInfo });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to connect to BLE device' });
  }
};

// Disconnect from BLE device
exports.disconnectBLEDevice = async (req, res) => {
  const { id } = req.body;
  try {
    await disconnectBLEDevice(id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to disconnect BLE device' });
  }
};

// Get BLE status
exports.getBLEStatus = async (req, res) => {
  try {
    const status = await getBLEStatusInfo();
    res.json({ status });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to get BLE status' });
  }
};
