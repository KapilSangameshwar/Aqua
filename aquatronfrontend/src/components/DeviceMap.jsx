import React, { useEffect, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import './DeviceMap.css';
import api from '../services/api';
import { Box, Typography, Paper } from '@mui/material';

const DeviceMap = ({ onlineDeviceIds = [] }) => {
  const [devices, setDevices] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    async function fetchDevices() {
      try {
  const response = await api.get('/device/devices/registered');
        setDevices(response.data);
      } catch (err) {
        setError('Failed to fetch devices: ' + (err.response?.data?.message || err.message));
      }
    }
    fetchDevices();
  }, []);

  // Default map center (India)
  const center = [20.5937, 78.9629];

  // Custom marker icons for online (green) and offline (red)
  const greenDotIcon = L.divIcon({
    className: 'leaflet-marker-icon-green leaflet-marker-glow',
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    popupAnchor: [0, -12],
    html: '<div></div>',
  });
  const redDotIcon = L.divIcon({
    className: 'leaflet-marker-icon-red leaflet-marker-glow',
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    popupAnchor: [0, -12],
    html: '<div></div>',
  });

  return (
    <Paper sx={{ p: 2, mb: 2, borderRadius: 3, background: '#23273a', color: '#e3e6f3' }}>
      <Typography variant="h5" sx={{ color: '#00bcd4', fontWeight: 700, mb: 2 }}>
        Registered Devices Map
      </Typography>
      {error && <Typography color="error">{error}</Typography>}
      <Box sx={{ height: 400, width: '100%' }}>
        <MapContainer center={center} zoom={5} style={{ height: '100%', width: '100%', borderRadius: 12 }}>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          {Array.isArray(devices) ? devices.filter(d => d.latitude && d.longitude).map(device => {
            const isOnline = onlineDeviceIds.includes(device.deviceId);
            return (
              <Marker
                key={device._id || device.deviceId}
                position={[device.latitude, device.longitude]}
                icon={isOnline ? greenDotIcon : redDotIcon}
              >
                <Popup>
                  <strong>{device.customName}</strong><br />
                  Device ID: {device.deviceId}<br />
                  Lat: {device.latitude}<br />
                  Lon: {device.longitude}<br />
                  Status: <span style={{color: isOnline ? 'limegreen' : 'red'}}>{isOnline ? 'Online' : 'Offline'}</span>
                </Popup>
              </Marker>
            );
          }) : []}
        </MapContainer>
      </Box>
    </Paper>
  );
};

export default DeviceMap;
