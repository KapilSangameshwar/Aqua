import React, { useEffect, useState } from 'react';
import { MenuItem, Select, FormControl, InputLabel, Box } from '@mui/material';
import api from '../services/api';

const DeviceDropdown = ({ selectedDeviceId, setSelectedDeviceId, onlineDeviceIds }) => {
  const [registeredDevices, setRegisteredDevices] = useState([]);

  useEffect(() => {
    async function fetchDevices() {
      try {
  const res = await api.get('/device/devices/registered');
        console.log('[Frontend] Registered devices API response:', res.data);
        setRegisteredDevices(res.data);
      } catch (err) {
        setRegisteredDevices([]);
      }
    }
    fetchDevices();
  }, []);

  // Show all registered devices to everyone; sort online ones first
  const allRegistered = Array.isArray(registeredDevices) ? registeredDevices : [];
  const sortedDevices = allRegistered.slice().sort((a, b) => {
    const aOnline = onlineDeviceIds.includes(a.deviceId);
    const bOnline = onlineDeviceIds.includes(b.deviceId);
    if (aOnline === bOnline) return (a.customName || a.deviceId).localeCompare(b.customName || b.deviceId);
    return aOnline ? -1 : 1;
  });

  return (
    <Box sx={{ minWidth: 220, mb: 2 }}>
      <FormControl fullWidth variant="outlined" size="small">
        <InputLabel id="device-dropdown-label">Select Device</InputLabel>
        <Select
          labelId="device-dropdown-label"
          value={selectedDeviceId || ''}
          label="Select Device"
          onChange={(e) => setSelectedDeviceId(e.target.value)}
        >
          {sortedDevices.length === 0 && (
            <MenuItem value="" disabled>
              No registered devices
            </MenuItem>
          )}
          {sortedDevices.map((dev) => (
            <MenuItem key={dev.deviceId} value={dev.deviceId}>
              {(onlineDeviceIds.includes(dev.deviceId) ? '🟢 ' : '⚪ ')}{dev.customName || dev.deviceId}
            </MenuItem>
          ))}
        </Select>
      </FormControl>
    </Box>
  );
};

export default DeviceDropdown;
