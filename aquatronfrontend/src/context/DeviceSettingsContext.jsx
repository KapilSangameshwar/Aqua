import React, { createContext, useContext, useState, useCallback } from 'react';
import api from '../api/axios';

const DeviceSettingsContext = createContext();

export function useDeviceSettings() {
  return useContext(DeviceSettingsContext);
}

export function DeviceSettingsProvider({ children }) {
  const [deviceSettings, setDeviceSettings] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Fetch device settings from backend
  const fetchDeviceSettings = useCallback(async (deviceId) => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.get('/device/settings', { 
        params: { deviceId },
        timeout: 10000 // 10 second timeout to match DeviceControl
      });
      setDeviceSettings(response.data);
    } catch (err) {
      // Only log error, do not block app or propagate error
      console.warn('Device settings unavailable (microcontroller likely not connected). Continuing without device settings.');
      setDeviceSettings({});
      setError('Device settings unavailable');
    } finally {
      setLoading(false);
    }
  }, []);

  // Update device settings in backend and state
  const updateDeviceSettings = useCallback(async (newSettings, deviceId) => {
    setDeviceSettings(newSettings);
    try {
  await api.post('/device/settings', { ...newSettings, deviceId });
    } catch (err) {
      setError('Failed to update device settings');
    }
  }, []);

  // Optionally, fetch on mount - DISABLED (requires deviceId)
  // useEffect(() => {
  //   fetchDeviceSettings();
  // }, [fetchDeviceSettings]);

  return (
    <DeviceSettingsContext.Provider value={{ deviceSettings, setDeviceSettings, fetchDeviceSettings, updateDeviceSettings, loading, error }}>
      {children}
    </DeviceSettingsContext.Provider>
  );
}
