
import React, { useState, useMemo } from 'react';
import { ThemeProvider, CssBaseline, Box } from '@mui/material';
import theme from './theme';
import lightTheme from './lightTheme';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import Login from './auth/Login';
import Home from './pages/Home';
import DeviceControl from './pages/DeviceControl';
import { DeviceSelectionProvider } from './context/DeviceSelectionContext';
import SignUp from './pages/SignUp';
import ForgotPassword from './pages/ForgotPassword';
import AdminPanel from './pages/AdminPanel';
import AnalyticsPage from './pages/AnalyticsPage';
import Sidebar from './pages/sidebar';
import HistoryPage from './pages/historyPage';
import AppBreadcrumbs from './components/AppBreadcrumbs';
import Preference from './pages/Preference';


const PrivateRoute = ({ children }) => {
  const { token } = useAuth();
  return token ? <>{children}</> : <Navigate to="/login" replace />;
};

const MainLayout = ({ children }) => (
  <Box sx={{ display: 'flex', minHeight: '100vh', background: 'transparent !important' }}>
    <Sidebar />
    <Box
      component="main"
      sx={{
        flexGrow: 1,
        p: 0,
        background: 'transparent !important',
        minHeight: '100vh',
        marginLeft: { md: '240px' },
        transition: { md: 'margin-left 0.3s' },
        width: { xs: '100vw', md: 'auto' },
      }}
    >
      <Box sx={{ p: { xs: 1, md: 3 }, background: 'transparent !important' }}>
        <AppBreadcrumbs />
        {children}
      </Box>
    </Box>
  </Box>
);


const App = () => {
  const [mode, setMode] = useState('dark');
  const muiTheme = useMemo(() => (mode === 'dark' ? theme : lightTheme), [mode]);
  return (
    <ThemeProvider theme={muiTheme}>
      <CssBaseline />
      <AuthProvider>
        <DeviceSelectionProvider>
          <Router>
            <Routes>
              <Route path="/history" element={
                <PrivateRoute><MainLayout><HistoryPage /></MainLayout></PrivateRoute>
              } />
              <Route path="/login" element={<Login />} />
              <Route path="/signup" element={<SignUp />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/" element={
                <PrivateRoute><MainLayout><Home /></MainLayout></PrivateRoute>
              } />
              <Route path="/device" element={
                <PrivateRoute><MainLayout><DeviceControl /></MainLayout></PrivateRoute>
              } />
              <Route path="/admin" element={
                <PrivateRoute><MainLayout><AdminPanel /></MainLayout></PrivateRoute>
              } />
              <Route path="/analytics" element={
                <PrivateRoute><MainLayout><AnalyticsPage /></MainLayout></PrivateRoute>
              } />
              <Route path="/preference" element={
                <PrivateRoute><MainLayout><Preference mode={mode} setMode={setMode} /></MainLayout></PrivateRoute>
              } />
            </Routes>
          </Router>
        </DeviceSelectionProvider>
      </AuthProvider>
    </ThemeProvider>
  );
};

export default App;
