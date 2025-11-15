const RegisteredDevice = require('../models/RegisteredDevice');

// Get all registered devices
exports.getRegisteredDevices = async (req, res) => {
  const devices = await RegisteredDevice.getAll();
  console.log('🔍 Backend returning registered devices:', JSON.stringify(devices, null, 2));
  res.json(devices);
};

// Register a new device
exports.registerDevice = async (req, res) => {
  const { deviceId, customName, latitude, longitude } = req.body;
  if (!deviceId || !customName) return res.status(400).json({ message: 'Device ID and custom name required.' });
  try {
    const insertId = await RegisteredDevice.create({ deviceId, customName, latitude, longitude });
    const device = await RegisteredDevice.findByDeviceId(deviceId);
    res.status(201).json(device);
  } catch (err) {
    console.error('Device registration error:', err);
    if (err.code === 11000) return res.status(409).json({ message: 'Device already registered.' });
    res.status(500).json({ message: 'Error registering device.' });
  }
};

// Update a device's custom name
exports.updateRegisteredDevice = async (req, res) => {
  const { id } = req.params;
  const { customName, latitude, longitude } = req.body;
  if (!customName) return res.status(400).json({ message: 'Custom name required.' });
  const update = {};
  if (customName !== undefined) update.customName = customName;
  if (latitude !== undefined) update.latitude = latitude;
  if (longitude !== undefined) update.longitude = longitude;
  const device = await RegisteredDevice.updateById(id, update);
  if (!device) return res.status(404).json({ message: 'Device not found.' });
  res.json(device);
};

// Delete a registered device
exports.deleteRegisteredDevice = async (req, res) => {
  const { id } = req.params;
  const deleted = await RegisteredDevice.deleteById(id);
  if (!deleted) return res.status(404).json({ message: 'Device not found.' });
  res.json({ message: 'Device deleted.' });
};

// Placeholder: Get online devices (should be replaced with real logic)
exports.getOnlineDevices = async (req, res) => {
  // Get online devices from wsDeviceMap (in-memory connection tracking)
  // This includes all devices that have sent heartbeats, even if not registered in DB
  const { getOnlineDeviceIds } = require('../services/deviceComm');
  const onlineDeviceIds = getOnlineDeviceIds();
  res.json(onlineDeviceIds);
};
