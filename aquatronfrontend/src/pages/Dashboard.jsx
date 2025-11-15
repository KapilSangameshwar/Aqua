import React, { useEffect, useState, useRef } from 'react';
import { useDeviceSelection } from '../context/DeviceSelectionContext';
import { Box, Typography, Paper, Alert } from '@mui/material';
import { Grid } from '@mui/material';
import DeviceMap from '../components/DeviceMap';
import DeviceDropdown from '../components/DeviceDropdown';
import { getSocket } from '../socket';
import api from '../services/api';
import { useAuth } from '../auth/AuthContext';
import DeviceControl from './DeviceControl';

const Home = ({ renderDeviceControl }) => {
  const { role } = useAuth();
  const [deviceData, setDeviceData] = useState('');
  // Remove deviceStatus state, use onlineDeviceIds for status
  const [error, setError] = useState('');
  const [onlineDeviceIds, setOnlineDeviceIds] = useState([]); // deviceId[]
  const pollingRef = useRef();
  const { selectedDeviceId, setSelectedDeviceId } = useDeviceSelection();
  const [deviceIdToName, setDeviceIdToName] = useState({}); // { deviceId: customName }
  
  // Heartbeat timeout tracking - Map of deviceId to timeout ID
  const heartbeatTimeoutsRef = useRef(new Map());

  // Helper to render device info (now inside Home for access to state)
  const isDeviceOnline = selectedDeviceId && onlineDeviceIds.includes(selectedDeviceId);
  const renderDeviceInfo = () => {
    if (!selectedDeviceId) {
      return (
        <Typography variant="body1" sx={{ color: '#ff1744' }}>
          No device selected.
        </Typography>
      );
    }
    if (!isDeviceOnline) {
      return (
        <Typography variant="body1" sx={{ color: '#ff1744' }}>
          Device is offline.
        </Typography>
      );
    }
    if (!deviceData) {
      return (
        <Typography variant="body1" sx={{ color: '#ff1744' }}>
          No data yet for this device.
        </Typography>
      );
    }
    let parsed = null;
    if (typeof deviceData === 'object' && deviceData !== null) {
      parsed = deviceData;
    } else if (
      typeof deviceData === 'string' &&
      (deviceData.trim().startsWith('{') || deviceData.trim().startsWith('['))
    ) {
      try {
        parsed = JSON.parse(deviceData);
      } catch (e) {
        parsed = null;
      }
    }
    let text = '';
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      text = Object.entries(parsed)
        .map(([key, value]) => `${key}: ${String(value)}`)
        .join('\n');
    } else {
      text = String(deviceData);
    }
    return (
      <Box>
        <Typography variant="body1" sx={{ fontWeight: 'bold', color: '#00eaff', mb: 1 }}>
          Device Info
        </Typography>
        <Box sx={{ overflowX: 'auto', background: '#181c28', borderRadius: 2, p: 2 }}>
          <div style={{ color: '#e3e6f3', whiteSpace: 'pre-line', fontFamily: 'monospace', fontSize: '1rem' }}>{text}</div>
        </Box>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          Last heartbeat: {new Date().toLocaleTimeString()}
        </Typography>
      </Box>
    );
  };

  useEffect(() => {
    const socket = getSocket();
    const timeoutsMap = heartbeatTimeoutsRef.current;
    
    // Helper function to mark device as online with 30-second timeout
    const markDeviceOnline = (deviceId) => {
      // Clear any existing timeout for this device
      if (timeoutsMap.has(deviceId)) {
        clearTimeout(timeoutsMap.get(deviceId));
      }
      
      // Add device to online list
      setOnlineDeviceIds((prev) => {
        return prev.includes(deviceId) ? prev : [...prev, deviceId];
      });
      
      // Set 30-second timeout to remove device from online list
      const timeoutId = setTimeout(() => {
        console.log(`[Frontend] Device ${deviceId} heartbeat timeout - marking offline`);
        setOnlineDeviceIds((prev) => prev.filter((id) => id !== deviceId));
        timeoutsMap.delete(deviceId);
      }, 30000); // 30 seconds
      
      timeoutsMap.set(deviceId, timeoutId);
    };
    
    // Track online devices from socket events (for instant UI feedback)
    socket.on('device-status', (data) => {
      if (data && data.deviceId) {
        console.log('[Frontend] device-status event:', data);
        
        // If device is coming online or sending heartbeat, mark it online with timeout
        if (data.online === true || data.type === 'heartbeat' || data.status === 'heartbeat_received') {
          markDeviceOnline(data.deviceId);
          setDeviceIdToName((prev) => ({ ...prev, [data.deviceId]: data.customName || data.deviceId }));
        } else if (data.online === false) {
          // Explicit offline event - clear timeout and remove from list
          if (timeoutsMap.has(data.deviceId)) {
            clearTimeout(timeoutsMap.get(data.deviceId));
            timeoutsMap.delete(data.deviceId);
          }
          setOnlineDeviceIds((prev) => prev.filter((id) => id !== data.deviceId));
        }
      }
    });
    
    // Listen for device data only for selected device
    socket.on('device-data', (data) => {
      if (data.deviceId && data.deviceId === selectedDeviceId) {
        setDeviceData(data.payload || JSON.stringify(data));
        
        // Also treat device-data as a heartbeat indicator
        if (data.type === 'heartbeat') {
          markDeviceOnline(data.deviceId);
        }
      }
    });
    
    socket.on('device-error', (err) => setError(err));

    // Poll /api/device/devices/online every 5 seconds to sync onlineDeviceIds with backend
    async function pollOnlineDevices() {
      try {
  const res = await api.get('/device/devices/online');
        if (Array.isArray(res.data)) {
          // Sync with backend, but preserve our timeout-based tracking
          res.data.forEach(deviceId => {
            if (!onlineDeviceIds.includes(deviceId)) {
              markDeviceOnline(deviceId);
            }
          });
        }
      } catch (e) {
        // Optionally handle error
      }
    }
    pollOnlineDevices();
    pollingRef.current = setInterval(pollOnlineDevices, 5000);

    return () => {
      socket.off('device-data');
      socket.off('device-error');
      socket.off('device-status');
      if (pollingRef.current) clearInterval(pollingRef.current);
      
      // Clear all heartbeat timeouts on unmount
      timeoutsMap.forEach((timeoutId) => clearTimeout(timeoutId));
      timeoutsMap.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDeviceId]);

  return (
  <Box p={3} sx={{ background: theme => theme.palette.background.default, minHeight: '100vh', borderRadius: 3 }}>
    {/* Namebar at the top - single heading only */}
  <Box sx={{ mb: 1.5, p: 2, background: theme => theme.palette.background.paper, borderRadius: 2, display: 'flex', alignItems: 'center', justifyContent: 'flex-start' }}>
      <Typography variant="h4" sx={{ letterSpacing: 2, color: theme => theme.palette.primary.main, fontWeight: 700 }}>
        Home
      </Typography>
    </Box>

  <Grid container spacing={3}>
      <Grid item xs={12} md={6}>
        <Paper
          elevation={12}
          sx={theme => ({
            p: 2,
            mb: 2,
            borderRadius: '20px',
            background: theme.palette.background.paper,
            color: theme.palette.text.primary,
            border: `4px solid ${theme.palette.primary.main}`,
            boxShadow: `0 8px 32px 0 ${theme.palette.primary.main}44`,
            minHeight: 120,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            alignItems: 'flex-start',
            zIndex: 10,
          })}
        >
          <Typography variant="subtitle2" sx={theme => ({ color: theme.palette.primary.main, fontWeight: 700, letterSpacing: 1 })}>
            Device Status:
          </Typography>
          <Typography variant="body2" sx={{ fontWeight: 700, fontSize: '1.2rem', color: isDeviceOnline ? '#00ff00' : '#ff1744', mt: 1 }}>
            {selectedDeviceId ? (isDeviceOnline ? 'Online' : 'Offline') : 'No device selected'}
          </Typography>
        </Paper>
      </Grid>
      <Grid item xs={12} md={6}>
        <Paper
          elevation={12}
          sx={theme => ({
            p: 2,
            mb: 2,
            borderRadius: '20px',
            background: theme.palette.background.paper,
            color: theme.palette.text.primary,
            border: `4px solid ${theme.palette.secondary.main}`,
            boxShadow: `0 8px 32px 0 ${theme.palette.secondary.main}44`,
            minHeight: 120,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            alignItems: 'flex-start',
            zIndex: 10,
            transition: 'transform 0.2s, box-shadow 0.2s',
            '&:hover': {
              transform: 'scale(1.03)',
              boxShadow: `0 12px 40px 0 ${theme.palette.secondary.main}cc`,
            },
          })}
        >
          <Typography variant="h6" sx={theme => ({ color: theme.palette.secondary.main, fontWeight: 800, letterSpacing: 1 })}>
            Live Device Data
          </Typography>
          {/* Device Dropdown for online registered devices */}
          <DeviceDropdown
            selectedDeviceId={selectedDeviceId}
            setSelectedDeviceId={setSelectedDeviceId}
            onlineDeviceIds={onlineDeviceIds}
          />
          {/* Device Info Section */}
          {renderDeviceInfo()}
        </Paper>
      </Grid>
    </Grid>

    {/* Device Map Section */}
    <DeviceMap onlineDeviceIds={onlineDeviceIds} />

    {/* If renderDeviceControl is true, render DeviceControl and pass selectedDeviceId */}
    {renderDeviceControl && (
      <DeviceControl selectedDeviceId={selectedDeviceId} />
    )}

    {error && <Alert severity="error">{error}</Alert>}
    <Typography variant="body2" sx={{ mt: 2, color: 'secondary.light', fontWeight: 700 }}>
      Role: {role}
    </Typography>
  </Box>
  );
}

export default Home;
