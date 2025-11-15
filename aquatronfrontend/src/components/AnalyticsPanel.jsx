
import React, { useState, useEffect } from 'react';
import { MenuItem, Select, FormControl, InputLabel, TextField } from '@mui/material';
import { Grid, Card, CardContent, Typography, Box, IconButton, CircularProgress, Alert } from '@mui/material';
import { ExpandMore, ExpandLess } from '@mui/icons-material';
import { Line, Bar, Pie } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Title,
  Tooltip,
  Legend
} from 'chart.js';
import axios from 'axios';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Title,
  Tooltip,
  Legend
);


const defaultKPIs = [
  { label: 'Total Logs', value: 0 },
  { label: 'Unique Users', value: 0 },
  { label: 'Avg Element Count', value: 0 },
  { label: 'Avg Total Quantity', value: 0 },
];

const TIMEFRAMES = [
  { label: '7 days', value: 7 },
  { label: '15 days', value: 15 },
  { label: '30 days', value: 30 },
  { label: '6 months', value: 180 },
  { label: 'Custom', value: 'custom' },
];

const AnalyticsPanel = ({ expanded = true, onToggle }) => {
  const [isExpanded, setIsExpanded] = useState(expanded);
  const [kpis, setKpis] = useState(defaultKPIs);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [trendData, setTrendData] = useState(null);
  const [topElements, setTopElements] = useState(null);
  const [deviceTypeData, setDeviceTypeData] = useState(null);
  const [quantityTop5Data, setQuantityTop5Data] = useState(null);
  const [locationPackets, setLocationPackets] = useState(null);
  const [locationQuantities, setLocationQuantities] = useState(null);
  const [elementList, setElementList] = useState([]);
  const [selectedElement, setSelectedElement] = useState('');
  const [elementAnalytics, setElementAnalytics] = useState(null);
  const [timeframe, setTimeframe] = useState(7);
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      setError(null);
      try {
  const token = sessionStorage.getItem('token');
        const config = token ? { headers: { Authorization: `Bearer ${token}` } } : {};
        let url = `/api/history/all?limit=1000`;
        let startDate, endDate;
        if (timeframe === 'custom' && customStart && customEnd) {
          startDate = new Date(customStart);
          endDate = new Date(customEnd);
        } else {
          endDate = new Date();
          startDate = new Date();
          startDate.setDate(endDate.getDate() - (typeof timeframe === 'number' ? timeframe : 7));
        }
        url += `&from=${startDate.toISOString()}&to=${endDate.toISOString()}`;
        const allResponse = await axios.get(url, config);
        const logs = allResponse.data || [];

        // Build element list
        const allElements = new Set();
        logs.forEach(log => (log.elements || []).forEach(e => allElements.add(e.symbol)));
        setElementList(Array.from(allElements));

        // Average number of elements used per day
        const dayMap = {};
        logs.forEach(log => {
          const d = new Date(log.timestamp).toLocaleDateString();
          if (!dayMap[d]) dayMap[d] = [];
          dayMap[d].push(log);
        });
        const avgElementsPerDay = Object.values(dayMap).reduce((sum, logs) => sum + logs.reduce((acc, log) => acc + (log.elements?.length || 0), 0), 0) / Object.keys(dayMap).length || 0;

        // Average number of elements per parameter (per log)
        const avgElementsPerParam = logs.length ? logs.reduce((acc, log) => acc + (log.elements?.length || 0), 0) / logs.length : 0;

        // Location with most packets sent
        const locationPacketCounts = {};
        logs.forEach(log => {
          if (log.location) locationPacketCounts[log.location] = (locationPacketCounts[log.location] || 0) + 1;
        });
        const sortedLocPackets = Object.entries(locationPacketCounts).sort((a, b) => b[1] - a[1]);
        setLocationPackets({
          labels: sortedLocPackets.map(([loc]) => loc),
          datasets: [{ label: 'Packets Sent', data: sortedLocPackets.map(([, v]) => v), backgroundColor: '#90caf9' }]
        });

        // Location with most element quantity (for selectable elements)
        const locationElementQuantities = {};
        logs.forEach(log => {
          if (log.location && log.elements) {
            log.elements.forEach(e => {
              if (!locationElementQuantities[log.location]) locationElementQuantities[log.location] = 0;
              if (typeof e.quantity === 'number') locationElementQuantities[log.location] += e.quantity;
            });
          }
        });
        const sortedLocQuantities = Object.entries(locationElementQuantities).sort((a, b) => b[1] - a[1]);
        setLocationQuantities({
          labels: sortedLocQuantities.map(([loc]) => loc),
          datasets: [{ label: 'Element Quantity', data: sortedLocQuantities.map(([, v]) => v), backgroundColor: '#ffb300' }]
        });

        // Top 5 elements
        const elementCounts = {};
        const elementQuantities = {};
        logs.forEach(log => {
          (log.elements || []).forEach(e => {
            elementCounts[e.symbol] = (elementCounts[e.symbol] || 0) + 1;
            if (!elementQuantities[e.symbol]) {
              elementQuantities[e.symbol] = [];
            }
            if (typeof e.quantity === 'number') {
              elementQuantities[e.symbol].push(e.quantity);
            }
          });
        });
        const sorted = Object.entries(elementCounts).sort((a,b)=>b[1]-a[1]).slice(0,5);
        setTopElements({
          labels: sorted.map(([k])=>k),
          datasets: [{ label: 'Selections', data: sorted.map(([,v])=>v), backgroundColor: '#90caf9' }]
        });

        // Top 5 quantity values for each of the top 5 elements
        const top5QuantitiesPerElement = sorted.map(([symbol]) => {
          const quantities = (elementQuantities[symbol] || []).slice();
          quantities.sort((a, b) => b - a);
          while (quantities.length < 5) quantities.push(null);
          return quantities.slice(0, 5);
        });
        const quantityTop5Datasets = Array.from({ length: 5 }, (_, i) => ({
          label: `Top ${i + 1}`,
          data: top5QuantitiesPerElement.map(qArr => qArr[i]),
          backgroundColor: `hsl(${30 + i * 40}, 80%, 60%)`
        }));
        setQuantityTop5Data({
          labels: sorted.map(([k]) => k),
          datasets: quantityTop5Datasets
        });

        // Device type pie
        const typeCounts = {};
        logs.forEach(log => {
          if(log.transportMode) typeCounts[log.transportMode] = (typeCounts[log.transportMode]||0)+1;
        });
        setDeviceTypeData({
          labels: Object.keys(typeCounts),
          datasets: [{ data: Object.values(typeCounts), backgroundColor: ['#90caf9','#1976d2','#bdbdbd','#ffb300'] }]
        });

        // KPIs
        setKpis([
          { label: 'Total Logs', value: logs.length },
          { label: 'Avg Elements/Day', value: avgElementsPerDay.toFixed(2) },
          { label: 'Avg Elements/Parameter', value: avgElementsPerParam.toFixed(2) },
        ]);

        // Per-element analytics
        if (selectedElement) {
          const elementLogs = logs.filter(log => (log.elements || []).some(e => e.symbol === selectedElement));
          const totalUsed = elementLogs.length;
          const totalQuantity = elementLogs.reduce((sum, log) => {
            const e = (log.elements || []).find(e => e.symbol === selectedElement);
            return sum + (e && typeof e.quantity === 'number' ? e.quantity : 0);
          }, 0);
          setElementAnalytics({ totalUsed, totalQuantity });
        } else {
          setElementAnalytics(null);
        }
      } catch (err) {
        let msg = 'Failed to load analytics chart data';
        if (err.response) {
          msg += `: ${err.response.status} ${err.response.statusText}`;
          if (err.response.data && err.response.data.message) {
            msg += ` - ${err.response.data.message}`;
          }
        } else if (err.request) {
          msg += ': No response from server';
        } else if (err.message) {
          msg += `: ${err.message}`;
        }
        setError(msg);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [timeframe, customStart, customEnd, selectedElement]);

  return (
  <Box mt={4} sx={theme => ({ border: `4px solid ${theme.palette.primary.main}`, background: theme.palette.background.paper, borderRadius: 2, p: 2 })}>
      <Box display="flex" alignItems="center" mb={2}>
  <Typography variant="h6" sx={{ flexGrow: 1 }}>Analytics</Typography>
        <FormControl size="small" sx={{ minWidth: 120, mr: 2 }}>
          <InputLabel>Timeframe</InputLabel>
          <Select
            value={timeframe}
            label="Timeframe"
            onChange={e => setTimeframe(e.target.value)}
          >
            {TIMEFRAMES.map(tf => <MenuItem key={tf.value} value={tf.value}>{tf.label}</MenuItem>)}
          </Select>
        </FormControl>
        {timeframe === 'custom' && (
          <>
            <TextField
              type="date"
              size="small"
              label="Start"
              value={customStart}
              onChange={e => setCustomStart(e.target.value)}
              sx={{ mr: 1 }}
              InputLabelProps={{ shrink: true }}
            />
            <TextField
              type="date"
              size="small"
              label="End"
              value={customEnd}
              onChange={e => setCustomEnd(e.target.value)}
              InputLabelProps={{ shrink: true }}
            />
          </>
        )}
        <IconButton onClick={() => { setIsExpanded(e => !e); onToggle && onToggle(!isExpanded); }}>
          {isExpanded ? <ExpandLess /> : <ExpandMore />}
        </IconButton>
      </Box>
      <Box mb={2}>
        <FormControl size="small" sx={{ minWidth: 180 }}>
          <InputLabel id="element-select-label">Select Element</InputLabel>
          <Select
            labelId="element-select-label"
            value={selectedElement}
            label="Select Element"
            onChange={e => setSelectedElement(e.target.value)}
            renderValue={val => val ? val : 'All Elements'}
          >
            <MenuItem value=""><em>All Elements</em></MenuItem>
            {elementList.map(el => <MenuItem key={el} value={el}>{el}</MenuItem>)}
          </Select>
        </FormControl>
        {selectedElement && elementAnalytics && (
          <Box ml={2} display="inline-block">
            <Typography variant="body2">Total Used: <b>{elementAnalytics.totalUsed}</b></Typography>
            <Typography variant="body2">Total Quantity: <b>{elementAnalytics.totalQuantity}</b></Typography>
          </Box>
        )}
      </Box>
      {loading ? (
        <Box display="flex" justifyContent="center" alignItems="center" minHeight={200}><CircularProgress /></Box>
      ) : error ? (
        <Alert severity="error">{error}</Alert>
      ) : isExpanded && (
        <Grid container spacing={2}>
          {/* KPI Cards */}
          {kpis.map((kpi, idx) => (
            <Grid item xs={6} md={3} key={kpi.label}>
              <Card sx={theme => ({ borderRadius: 3, boxShadow: 2, background: theme.palette.background.paper, color: theme.palette.text.primary })}>
                <CardContent>
                  <Typography variant="subtitle2" color="textSecondary">{kpi.label}</Typography>
                  <Typography variant="h5">{kpi.value}</Typography>
                </CardContent>
              </Card>
            </Grid>
          ))}
          {/* Charts */}
          <Grid item xs={12} md={6}>
            <Card sx={theme => ({ borderRadius: 3, boxShadow: 2, background: theme.palette.background.paper, color: theme.palette.text.primary })}>
              <CardContent>
                <Typography variant="subtitle2">Location: Most Packets Sent</Typography>
                {locationPackets ? <Bar data={locationPackets} /> : <Typography>No data</Typography>}
              </CardContent>
            </Card>
          </Grid>
          <Grid item xs={12} md={6}>
            <Card sx={theme => ({ borderRadius: 3, boxShadow: 2, background: theme.palette.background.paper, color: theme.palette.text.primary })}>
              <CardContent>
                <Typography variant="subtitle2">Location: Most Element Quantity</Typography>
                {locationQuantities ? <Bar data={locationQuantities} /> : <Typography>No data</Typography>}
              </CardContent>
            </Card>
          </Grid>
          <Grid item xs={12} md={6}>
            <Card sx={theme => ({ borderRadius: 3, boxShadow: 2, background: theme.palette.background.paper, color: theme.palette.text.primary })}>
              <CardContent>
                <Typography variant="subtitle2">Top 5 Elements</Typography>
                {topElements ? <Bar data={topElements} /> : <Typography>No data</Typography>}
              </CardContent>
            </Card>
          </Grid>
          <Grid item xs={12} md={6}>
            <Card sx={theme => ({ borderRadius: 3, boxShadow: 2, background: theme.palette.background.paper, color: theme.palette.text.primary })}>
              <CardContent>
                <Typography variant="subtitle2">Top 5 Quantities for Top 5 Elements</Typography>
                {quantityTop5Data ? <Bar data={quantityTop5Data} options={{ responsive: true, plugins: { legend: { display: true } } }} /> : <Typography>No data</Typography>}
              </CardContent>
            </Card>
          </Grid>
          <Grid item xs={12} md={6}>
            <Card sx={theme => ({ borderRadius: 3, boxShadow: 2, background: theme.palette.background.paper, color: theme.palette.text.primary })}>
              <CardContent>
                <Typography variant="subtitle2">Most Used Transport Mode</Typography>
                {deviceTypeData ? <Pie data={deviceTypeData} /> : <Typography>No data</Typography>}
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      )}
    </Box>
  );
};

export default AnalyticsPanel;
