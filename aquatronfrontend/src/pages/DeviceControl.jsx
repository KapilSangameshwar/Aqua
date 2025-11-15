import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useDeviceSelection } from '../context/DeviceSelectionContext';
import { 
  Box, 
  Typography, 
  Alert, 
  Button, 
  Card,
  CardContent,
  ButtonGroup
} from '@mui/material';
import { 
  Send as SendIcon,
  FileDownload as DownloadIcon,
  FileUpload as UploadIcon
} from '@mui/icons-material';
import api from '../api/axios';
import { getSocket } from '../socket';
import { useAuth } from '../auth/AuthContext';
import SortableTable from '../components/SortableTable';
import DeviceFeedbackTable from '../components/DeviceFeedbackTable';
import { 
  exportComprehensiveData, 
  importComprehensiveData, 
  createComprehensiveTemplate
} from '../utils/excelUtils';

// ...existing code...

const DeviceControl = () => {
  const { selectedDeviceId } = useDeviceSelection();
  const { role } = useAuth();
  const [deviceSettings, setDeviceSettings] = useState({});
  const [elementChecklist, setElementChecklist] = useState([]);
  const [alert, setAlert] = useState(null);
  const [loading, setLoading] = useState(false);
  const [settingsLoading, setSettingsLoading] = useState(false);

  const fileInputRef = useRef(null);
  const [transportMode, setTransportMode] = useState('auto');
  const [transportLoading, setTransportLoading] = useState(false);
  // Fetch current transport mode on mount
  useEffect(() => {
    const fetchTransportMode = async () => {
      try {
  const response = await api.get('/device/transport-mode');
        setTransportMode(response.data.mode || 'auto');
      } catch (error) {
        setAlert({ type: 'error', message: 'Failed to fetch transport mode' });
      }
    };
    fetchTransportMode();
  }, []);

  // Change transport mode
  const handleTransportModeChange = async (mode) => {
    setTransportLoading(true);
    try {
  const response = await api.post('/device/transport-mode', { mode });
      setTransportMode(response.data.mode);
      setAlert({ type: 'success', message: `Transport mode set to ${response.data.mode}` });
    } catch (error) {
      setAlert({ type: 'error', message: 'Failed to set transport mode' });
    }
    setTransportLoading(false);
  };
  // Remove local deviceId state, use selectedDeviceId from props
  // Feedback/ADC/statistics state
  const [feedbackInfo, setFeedbackInfo] = useState(null);
// ...existing code...

  // Get deviceId from socket events
  useEffect(() => {
    const socket = getSocket();
    // Listen for device-feedback events (new event from backend)
    socket.on('device-feedback', (data) => {
      setFeedbackInfo(data);
    });
    socket.on('device-ack', (ack) => {
      if (ack && ack.ack) {
        setAlert({ type: 'success', message: ack.message || 'ACK_OK' });
      } else if (ack) {
        setAlert({ type: 'error', message: `ACK error ${ack.status}: ${ack.message || 'Unknown error'}` });
      }
    });
    return () => {
      socket.off('device-feedback');
      socket.off('device-ack');
    };
  }, []);
  // --- FEEDBACK/ADC/STATISTICS REQUEST HANDLERS ---
  // Removed unused handleGetFeedbackInfo function
  // Removed handleGetADCData and handleGetStatData (no longer used)

  // Removed filteredElements and searchTerm logic (already deleted)

  // Utility and handler functions used in JSX
  const getSelectedElementsFromChecklist = () => {
    return elementChecklist
      .filter(item => item.checked)
      .map(item => ({
        symbol: item.symbol,
        name: item.name,
        quantity: item.quantity,
        vout_base: item.vout_base,
        freq: item.freq
      }));
  };

  const handleChecklistChange = (symbol, checked) => {
    setElementChecklist(prev => {
      // First update the checked status
      const updatedChecklist = prev.map(item =>
        item.symbol === symbol ? { ...item, checked } : item
      );
      
      // Then sort: checked items first, then unchecked items
      return updatedChecklist.sort((a, b) => {
        if (a.checked && !b.checked) return -1;
        if (!a.checked && b.checked) return 1;
        return 0; // Keep original order within each group
      });
    });
  };

  // Removed unused: handleChecklistQuantityChange (already deleted)

  const handleCustomQtyChange = (symbol, quantity) => {
    setElementChecklist(prev =>
      prev.map(item =>
        item.symbol === symbol ? { ...item, quantity: Number(quantity) } : item
      )
    );
  };

  const handleTestSubmit = async (e) => {
    e.preventDefault();
    console.log('🔍 handleTestSubmit called');

    if (!selectedDeviceId) {
      setAlert({ type: 'error', message: 'Please select a device before sending parameters.' });
      return;
    }

    const selectedFromChecklist = getSelectedElementsFromChecklist();
    if (selectedFromChecklist.length === 0) {
      setAlert({ type: 'error', message: 'Please select at least one element from the checklist' });
      return;
    }
    try {
      setLoading(true);
      const testData = selectedFromChecklist.map(element => ({
        symbol: element.symbol,
        quantity: element.quantity
      }));

      console.log('🔍 Sending test data:', testData);
      console.log('🔍 API call to /device/sw-parameters');

  const response = await api.post('/device/sw-parameters', {
        elements: testData,
        deviceId: selectedDeviceId // Always include deviceId in request body
      });
      console.log('🔍 API response received:', response);

      setAlert({ type: 'success', message: 'Test parameters sent successfully!' });
      setElementChecklist(prev => prev.map(item => ({ ...item, checked: false })));
    } catch (error) {
      console.error('🔍 API call failed:', error);
      console.error('🔍 Error details:', error.response?.data, error.response?.status);
      setAlert({ type: 'error', message: 'Failed to send test parameters' });
    } finally {
      setLoading(false);
    }
  };

  const handleDeviceSettingsEdit = async (rowIndex, columnId, value) => {
    const updatedSettings = { ...deviceSettings };
    const settingKey = Object.keys(updatedSettings).filter(key => key !== 'vout_table')[rowIndex];
    if (settingKey) {
      updatedSettings[settingKey] = value;
      setDeviceSettings(updatedSettings);
      try {
  await api.post('/device/settings', {
          ...updatedSettings,
          deviceId: selectedDeviceId
        });
        setAlert({ type: 'success', message: 'Device settings updated successfully!' });
      } catch (error) {
        setAlert({ type: 'error', message: 'Failed to update device settings' });
      }
    }
  };

  // Fetch device settings on-demand (sends CMD_GET_DEVICE_SETTINGS via backend)
  const handleGetDeviceSettings = async () => {
    console.log('🔍 handleGetDeviceSettings called, selectedDeviceId:', selectedDeviceId);
    
    if (!selectedDeviceId) {
      setAlert({ type: 'error', message: 'Please select a device first' });
      return;
    }
    
    try {
      setSettingsLoading(true);
      console.log('🔍 API Request: GET /device/settings', selectedDeviceId);
      
      // Use GET request with deviceId as query parameter and 10-second timeout
      const res = await api.get('/device/settings', { 
        params: { deviceId: selectedDeviceId },
        timeout: 10000 // 10 second timeout
      });
      
      console.log('✅ Device settings response:', res.data);
      // Expecting a structured object with settings
      if (res && res.data) {
        // Check if it's a timeout/pending response
        if (res.data.status === 'pending') {
          setAlert({ type: 'warning', message: res.data.message || 'Device did not respond in time' });
        } else {
          setDeviceSettings(res.data);
          setAlert({ type: 'success', message: 'Device settings fetched successfully' });
        }
      } else {
        setAlert({ type: 'warning', message: 'No settings returned from device' });
      }
    } catch (error) {
      console.error('❌ Failed to fetch device settings:', error);
      
      if (error.code === 'ECONNABORTED') {
        setAlert({ type: 'error', message: 'Request timeout - device did not respond' });
      } else {
        setAlert({ type: 'error', message: error?.response?.data?.error || error?.response?.data?.message || 'Failed to fetch device settings' });
      }
    } finally {
      setSettingsLoading(false);
    }
  };

  // Excel import/export functions for STP using utility functions
  const exportSTP = () => {
    try {
      // Prepare STP data with quantities from checklist
      const selectedFromChecklist = getSelectedElementsFromChecklist();
      
      if (selectedFromChecklist.length === 0) {
        setAlert({ type: 'error', message: 'Please select elements from the checklist to export' });
        return;
      }

      const stpData = selectedFromChecklist.map(element => ({
        symbol: element.symbol,
        name: element.name,
        quantity: element.quantity,
        vout_base: element.vout_base,
        freq: element.freq
      }));

      const result = exportComprehensiveData(deviceSettings, stpData, 'stp_and_device_settings.xlsx', {
        includeValidation: true,
        timestamp: new Date().toISOString()
      });

      if (result.success) {
        setAlert({ type: 'success', message: 'STP and device settings exported successfully!' });
      } else {
        setAlert({ type: 'error', message: `Export failed: ${result.message}` });
      }
    } catch (error) {
      console.error('Export error:', error);
      setAlert({ type: 'error', message: 'Failed to export STP parameters' });
    }
  };

  const importSTP = async (event) => {
    const file = event.target.files[0];
    if (!file) return;

    try {
      setLoading(true);
      
      const result = await importComprehensiveData(file, {
        validateData: true,
        allowUnknownParameters: false
      });

      if (result.success) {
        // Update STP data in checklist
        if (result.stpData && result.stpData.length > 0) {
          const updatedChecklist = elementChecklist.map(checklistItem => {
            const importedData = result.stpData.find(row => row.symbol === checklistItem.symbol);
            if (importedData) {
              return {
                ...checklistItem,
                quantity: Number(importedData.quantity) || checklistItem.defaultQuantity,
                checked: true
              };
            }
            return checklistItem;
          });
          
          setElementChecklist(updatedChecklist);
        }

        // Update device settings
        if (result.deviceSettings && Object.keys(result.deviceSettings).length > 0) {
          setDeviceSettings(prev => ({ ...prev, ...result.deviceSettings }));
        }

        // Show validation warnings if any
        if (result.warnings && result.warnings.length > 0) {
          setAlert({ 
            type: 'warning', 
            message: `Import completed with warnings: ${result.warnings.join(', ')}` 
          });
        } else {
          setAlert({ type: 'success', message: 'STP and device settings imported successfully!' });
        }

        // Show validation summary if available
        if (result.validation) {
          console.log('Import validation:', result.validation);
        }
      } else {
        setAlert({ type: 'error', message: `Import failed: ${result.message}` });
      }
    } catch (error) {
      console.error('Import error:', error);
      setAlert({ type: 'error', message: 'Failed to import STP parameters. Please check the file format.' });
    } finally {
      setLoading(false);
      event.target.value = '';
    }
  };

  const downloadSTPTemplate = () => {
    try {
      const result = createComprehensiveTemplate('stp_and_device_template.xlsx', {
        includeInstructions: true,
        includeValidationRules: true
      });

      if (result.success) {
        setAlert({ type: 'success', message: 'STP and device settings template downloaded successfully!' });
      } else {
        setAlert({ type: 'error', message: `Template download failed: ${result.message}` });
      }
    } catch (error) {
      console.error('Template download error:', error);
      setAlert({ type: 'error', message: 'Failed to download template' });
    }
  };

  // Removed exportSWPForDevice, exportControllerSWP, and related orphaned code (already deleted)

  // Available elements data with default quantities
  const ELEMENTS = useMemo(() => [
  { symbol: 'Li', name: 'Li', defaultQuantity: 100, vout_base: 3.71, freq: 2226 },
  { symbol: 'Ca', name: 'Ca', defaultQuantity: 100, vout_base: 2.95, freq: 1765 },
  { symbol: 'Na', name: 'Na', defaultQuantity: 100, vout_base: 3.032, freq: 1818 },
  { symbol: 'Cl', name: 'Cl', defaultQuantity: 100, vout_base: 3.916, freq: 2351 },
  { symbol: 'Fe', name: 'Fe', defaultQuantity: 100, vout_base: 4.558, freq: 2739 },
  { symbol: 'Zn', name: 'Zn', defaultQuantity: 100, vout_base: 4.167, freq: 2504 },
  { symbol: 'Cu', name: 'Cu', defaultQuantity: 100, vout_base: 4.557, freq: 2739 },
  { symbol: 'Pb', name: 'Pb', defaultQuantity: 100, vout_base: 3.321, freq: 1988 },
  { symbol: 'Mg', name: 'Mg', defaultQuantity: 100, vout_base: 3.63, freq: 2175 },
  { symbol: 'Mn', name: 'Mn', defaultQuantity: 100, vout_base: 4.497, freq: 2697 },
  { symbol: 'Cd', name: 'Cd', defaultQuantity: 100, vout_base: 3.711, freq: 2228 },
  { symbol: 'K', name: 'K', defaultQuantity: 100, vout_base: 2.454, freq: 1466 },
  { symbol: 'B', name: 'B', defaultQuantity: 100, vout_base: 5.256, freq: 3161 },
  { symbol: 'F', name: 'F', defaultQuantity: 100, vout_base: 3.896, freq: 2340 },
  { symbol: 'Mo', name: 'Mo', defaultQuantity: 100, vout_base: 4.147, freq: 2486 },
  { symbol: 'Ni', name: 'Ni', defaultQuantity: 100, vout_base: 4.661, freq: 2797 },
  { symbol: 'Se', name: 'Se', defaultQuantity: 100, vout_base: 3.423, freq: 2052 },
  { symbol: 'Si', name: 'Si', defaultQuantity: 100, vout_base: 3.814, freq: 2287 },
  { symbol: 'Ag', name: 'Ag', defaultQuantity: 100, vout_base: 4.043, freq: 2428 },
  { symbol: 'As', name: 'As', defaultQuantity: 100, vout_base: 3.711, freq: 2228 },
  { symbol: 'Hg', name: 'Hg', defaultQuantity: 100, vout_base: 3.568, freq: 2140 },
  { symbol: 'P', name: 'P', defaultQuantity: 100, vout_base: 3.402, freq: 2041 },
  { symbol: 'Al', name: 'Al', defaultQuantity: 100, vout_base: 4.065, freq: 2439 },
  { symbol: 'Cr', name: 'Cr', defaultQuantity: 100, vout_base: 1.343, freq: 797 },
  { symbol: 'Co', name: 'Co', defaultQuantity: 100, vout_base: 4.66, freq: 2797 },
  { symbol: 'Ba', name: 'Ba', defaultQuantity: 100, vout_base: 2.598, freq: 1554 },
  { symbol: 'Am', name: 'Am', defaultQuantity: 100, vout_base: 3.341, freq: 1999 },
  { symbol: 'NO', name: 'NO', defaultQuantity: 100, vout_base: 4.660, freq: 2797 }
  ], []);



  // Column definitions for Device Settings - non-editable for non-admin users
  const deviceSettingsColumns = [
    { id: 'setting', label: 'Setting', sortable: true, editable: false },
    { 
      id: 'value', 
      label: 'Value', 
      align: 'center', 
      sortable: true,
      editable: role === 'admin' || role === 'superadmin',
      type: 'number',
      inputProps: { min: 0 }
    },
    { 
      id: 'unit', 
      label: 'Unit', 
      align: 'center', 
      sortable: true,
      editable: false
    }
  ];



  // Fetch device settings
  // Removed unused fetchDeviceSettings helper

  // Removed fetchTransportMode and handleTransportModeChange (no longer used)

  useEffect(() => {
    const socket = getSocket();
    socket.on('device-settings-updated', (newSettings) => {
      setDeviceSettings(newSettings);
    });
    return () => {
      socket.off('device-settings-updated');
    };
  }, []);

  // Initialize element checklist with all elements
  useEffect(() => {
    const checklist = ELEMENTS.map(element => ({
      ...element,
      checked: false,
      quantity: element.defaultQuantity
    }));
    setElementChecklist(checklist);
  }, [ELEMENTS]);



  // Convert device settings to table data
  const deviceSettingsData = [
    { setting: 'Device ID', value: deviceSettings.device_id || selectedDeviceId || 'N/A', unit: '' },
    { setting: 'Firmware Version', value: deviceSettings.firmware_version || '1.2', unit: '' },
    { setting: 'Operating Mode', value: deviceSettings.operating_mode || transportMode, unit: '' },
    { setting: 'Freefall', value: deviceSettings.freefall !== undefined ? deviceSettings.freefall : 10, unit: 'ms' },
    { setting: 'HPTF', value: deviceSettings.hptf !== undefined ? deviceSettings.hptf : 500, unit: 'Hz' },
    { setting: 'Harmonic', value: deviceSettings.harmonic || 'FULL', unit: '' },
    { setting: 'Duration', value: deviceSettings.duration_ms !== undefined ? deviceSettings.duration_ms : 7000, unit: 'ms' }
  ];

  const isAdmin = role === 'admin' || role === 'superadmin';

  return (
  <Box sx={{ p: 3, maxWidth: 1400, mx: 'auto' }}>
  <Typography variant="h4" sx={theme => ({ mb: 3, fontWeight: 700, color: theme.palette.text.primary, letterSpacing: 1 })}>
        Device Control
      </Typography>
      <Box sx={{ mb: 3, display: 'flex', alignItems: 'center', gap: 2 }}>
  <Typography variant="subtitle1" sx={theme => ({ color: theme.palette.text.secondary, fontWeight: 500 })}>
          Transport Mode:
        </Typography>
  <ButtonGroup variant="outlined" sx={theme => ({ background: theme.palette.background.paper, borderRadius: 2 })} disabled={transportLoading}>
          {['auto', 'wifi', 'uart', 'bluetooth'].map((mode) => (
            <Button
              key={mode}
              variant={transportMode === mode ? 'contained' : 'outlined'}
              color={transportMode === mode ? 'primary' : 'inherit'}
              onClick={() => handleTransportModeChange(mode)}
              sx={{ fontWeight: 600, textTransform: 'capitalize', minWidth: 80 }}
              disabled={transportMode === mode || transportLoading}
            >
              {mode}
            </Button>
          ))}
        </ButtonGroup>
  {transportLoading && <Typography sx={theme => ({ color: theme.palette.text.secondary, ml: 2 })}>Switching...</Typography>}
      </Box>
      {alert && (
        <Alert 
          severity={alert.type} 
          sx={{ mb: 3 }}
          onClose={() => setAlert(null)}
        >
          {alert.message}
        </Alert>
      )}
      {/* --- UPDATED DEVICE CONTROL SECTION --- */}
      {/* Main Card: Device Control Section */}
  <Box sx={theme => ({ mb: 6, background: theme.palette.background.paper, borderRadius: 4, boxShadow: theme.shadows[4], p: { xs: 2, md: 4 }, display: 'flex', flexDirection: { xs: 'column', md: 'row' }, alignItems: 'stretch', gap: { xs: 4, md: 4 }, height: { md: 520, xs: 'auto' } })}>
        {/* Left: Import/Export/Download buttons above checklist, then checklist, then Send button, then selected elements */}
        <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'stretch', height: '100%' }}>
          {/* Import/Export/Download buttons */}
          <Box sx={{ mb: 2, display: 'flex', gap: 2, flexWrap: 'wrap' }}>
            <Button variant="outlined" sx={theme => ({ borderColor: theme.palette.divider, color: theme.palette.text.secondary, fontWeight: 500, ':hover': { background: theme.palette.action.hover, borderColor: theme.palette.text.primary } })} onClick={exportSTP} startIcon={<DownloadIcon />}>
              Export STP
            </Button>
            <Button variant="outlined" sx={theme => ({ borderColor: theme.palette.divider, color: theme.palette.text.secondary, fontWeight: 500, ':hover': { background: theme.palette.action.hover, borderColor: theme.palette.text.primary } })} onClick={downloadSTPTemplate} startIcon={<DownloadIcon />}>
              Download Template
            </Button>
            <Button variant="outlined" sx={theme => ({ borderColor: theme.palette.success.light, color: theme.palette.success.light, fontWeight: 500, ':hover': { background: theme.palette.action.hover, borderColor: theme.palette.success.light } })} onClick={() => fileInputRef.current.click()} startIcon={<UploadIcon />}>
              Import STP
            </Button>
            <input
              type="file"
              accept=".xlsx,.xls"
              ref={fileInputRef}
              style={{ display: 'none' }}
              onChange={importSTP}
            />
          </Box>
          {/* Spacer to separate Selected Elements and Feedback Info */}
          <Box sx={{ width: '100%', height: 32, background: 'transparent' }} />
          {/* Element Checklist */}
          <Typography variant="h6" sx={theme => ({ mb: 2, color: theme.palette.text.secondary, fontWeight: 600, letterSpacing: 0.5, minHeight: 32, display: 'flex', alignItems: 'center' })}>
            Element Checklist
          </Typography>
          <SortableTable
            columns={[
              { id: 'checked', label: '', align: 'center', sortable: false, render: (val, row) => (
                <input type="checkbox" checked={row.checked} onChange={e => handleChecklistChange(row.symbol, e.target.checked)} />
              ) },
              { id: 'symbol', label: 'Symbol', sortable: true },
              { id: 'name', label: 'Name', sortable: true },
              { id: 'quantity', label: 'Quantity', sortable: true, editable: true, type: 'number', inputProps: { min: 0 }, render: (val, row) => (
                <input type="number" value={row.quantity} min={0} style={{ width: 60, background: '#fff', color: '#222', border: '1px solid #ccc', borderRadius: 4 }} onChange={e => handleCustomQtyChange(row.symbol, e.target.value)} />
              ) },
              { id: 'vout_base', label: 'Vout Base', sortable: true },
              { id: 'freq', label: 'Freq', sortable: true }
            ]}
            data={elementChecklist}
            showIndex={true}
            showActions={false}
            editable={false}
          />
          {/* Send Parameters + Get Device Ready buttons */}
          <Box sx={{ mt: 2, mb: 2, display: 'flex', gap: 2, flexWrap: 'wrap' }}>
            <Button
              variant="contained"
              sx={theme => ({ background: theme.palette.primary.main, color: theme.palette.primary.contrastText, fontWeight: 600, boxShadow: theme.shadows[2] })}
              onClick={handleTestSubmit}
              disabled={loading}
              startIcon={<SendIcon />}
            >
              Send Test Parameters
            </Button>
            <Button
              variant="outlined"
              onClick={async () => {
                try {
                  await api.post('/device/ready', { deviceId: selectedDeviceId });
                  setAlert({ type: 'success', message: 'Requested device ready' });
                } catch (e) {
                  setAlert({ type: 'error', message: e?.response?.data?.error || 'Failed to request device ready' });
                }
              }}
            >
              Get Device Ready
            </Button>
          </Box>
          {/* Selected Elements Table */}
          <Box sx={theme => ({ background: theme.palette.background.paper, borderRadius: 4, boxShadow: theme.shadows[2], p: { xs: 2, md: 3 }, mb: 6 })}>
            <Typography variant="h6" sx={theme => ({ mb: 2, color: theme.palette.text.secondary, fontWeight: 600, letterSpacing: 0.5 })}>
              Selected Elements
            </Typography>
            <SortableTable
              columns={[ 
                { id: 'symbol', label: 'Symbol', sortable: true },
                { id: 'name', label: 'Name', sortable: true },
                { id: 'quantity', label: 'Quantity', sortable: true },
                { id: 'vout_base', label: 'Vout Base', sortable: true },
                { id: 'freq', label: 'Freq', sortable: true }
              ]}
              data={elementChecklist.filter(e => e.checked)}
              showIndex={true}
              showActions={false}
              editable={false}
            />
            {/* Device Feedback Info panel below Selected Elements */}
            <Box sx={theme => ({ background: theme.palette.background.paper, borderRadius: 4, boxShadow: theme.shadows[4], p: { xs: 2, md: 4 }, mt: 3 })}>
              <Typography variant="h6" gutterBottom sx={theme => ({ color: theme.palette.text.secondary, fontWeight: 600, letterSpacing: 0.5 })}>
                Device Feedback Info
              </Typography>
              <Card variant="outlined" sx={theme => ({ background: theme.palette.background.paper, color: theme.palette.text.primary, borderColor: theme.palette.divider, mt: 2 })}>
                <CardContent>
                  <Typography variant="subtitle1" sx={theme => ({ color: theme.palette.text.secondary, fontWeight: 600 })}>Feedback Info</Typography>
                  {feedbackInfo ? (
                    <DeviceFeedbackTable feedback={feedbackInfo} />
                  ) : (
                    <Typography variant="body2" sx={theme => ({ color: theme.palette.text.secondary, minHeight: 60 })}>
                      No feedback info received yet
                    </Typography>
                  )}
                </CardContent>
              </Card>
            </Box>
          </Box>
        </Box>
        {/* Right: Device Settings table aligned with checklist */}
        <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'stretch', height: '100%', mt: { xs: 0, md: 6 } }}>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2 }}>
            <Typography variant="h6" sx={theme => ({ color: theme.palette.text.secondary, fontWeight: 600, letterSpacing: 0.5, minHeight: 32, display: 'flex', alignItems: 'center' })}>
              Device Settings
            </Typography>
            <Button variant="contained" size="small" onClick={handleGetDeviceSettings} disabled={settingsLoading} startIcon={<DownloadIcon />}>
              {settingsLoading ? 'Fetching…' : 'Get Device Settings'}
            </Button>
          </Box>
          <SortableTable
            columns={deviceSettingsColumns}
            data={deviceSettingsData}
            onEdit={handleDeviceSettingsEdit}
            isAdmin={isAdmin}
            editable={isAdmin}
          />
        </Box>
      </Box>
    </Box>
  );
};

export default DeviceControl;
