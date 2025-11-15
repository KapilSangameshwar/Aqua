// src/components/Sidebar.jsx

import React, { useEffect, useState } from 'react';
import { Box, List, ListItemText, Divider, Typography, ListItemButton, Drawer, IconButton, AppBar, Toolbar } from '@mui/material';
import MenuIcon from '@mui/icons-material/Menu';
import { getSocket } from '../socket';
import { useAuth } from '../auth/AuthContext';
import Button from '@mui/material/Button';
import { useNavigate } from 'react-router-dom';



const Sidebar = () => {
  const { token, role, logout } = useAuth();
  const [deviceId, setDeviceId] = useState('');
  const [showEasterEgg, setShowEasterEgg] = useState(false);
  const [easterEggClicks, setEasterEggClicks] = useState(0);
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const socket = getSocket();
    socket.on('device-status', (data) => {
      if (data && data.deviceId) {
        setDeviceId(data.deviceId);
      }
    });
    return () => {
      socket.off('device-status');
    };
  }, []);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const handleLogin = () => {
    navigate('/login');
  };

  // Helper to close drawer on mobile navigation
  const handleNav = (href) => {
    navigate(href);
    setMobileOpen(false);
  };

  const drawerContent = (
    <Box
      sx={{ width: 240, bgcolor: 'background.paper', height: '100%', p: 2, position: 'relative' }}
    >
      <Typography variant="h6" sx={{ mb: 2 }}>
  AQUATRON
      </Typography>
      <Divider sx={{ mb: 2 }} />
      <Box sx={{ mb: 2 }}>
        <Typography variant="subtitle2">Live Device ID:</Typography>
        <Typography 
          variant="body2" 
          color={deviceId ? 'primary' : 'text.secondary'}
          sx={{ wordBreak: 'break-all', whiteSpace: 'pre-wrap', maxWidth: '100%' }}
        >
          {deviceId
            ? deviceId.replace(/(.{12})/g, '$1\n')
            : 'No device online'}
        </Typography>
      </Box>
      <List>
        <ListItemButton onClick={() => handleNav('/')}> <ListItemText primary="Home" /> </ListItemButton>
        <ListItemButton onClick={() => handleNav('/device')}> <ListItemText primary="Device Control" /> </ListItemButton>
        <ListItemButton onClick={() => handleNav('/history')}> <ListItemText primary="History" /> </ListItemButton>
        <ListItemButton onClick={() => handleNav('/analytics')}> <ListItemText primary="Analytics" /> </ListItemButton>
        {(role === 'admin' || role === 'superadmin') && (
          <ListItemButton onClick={() => handleNav('/admin')}> <ListItemText primary="Admin Panel" /> </ListItemButton>
        )}
      </List>
      <Box sx={{ position: 'absolute', bottom: 16, left: 0, width: '100%', textAlign: 'center' }}>
        {token && (
          <Button
            variant="outlined"
            color="primary"
            size="small"
            onClick={() => handleNav('/preference')}
            sx={{ mb: 1, width: '80%' }}
          >
            Preferences
          </Button>
        )}
        {token ? (
          <Button variant="outlined" color="secondary" size="small" onClick={handleLogout} sx={{ mb: 1, width: '80%' }}>
            Logout
          </Button>
        ) : (
          <Button variant="outlined" color="primary" size="small" onClick={handleLogin} sx={{ mb: 1, width: '80%' }}>
            Login
          </Button>
        )}
        <Typography
          variant="caption"
          sx={{ cursor: 'pointer', userSelect: 'none', display: 'block' }}
          onClick={() => {
            setEasterEggClicks((prev) => {
              const next = prev + 1;
              if (next >= 4) {
                setShowEasterEgg((v) => !v);
                return 0;
              }
              return next;
            });
          }}
        >
          {showEasterEgg ? 'WirelessMind' : 'Version 1.0'}
        </Typography>
  {/* Easter egg message removed as requested */}
      </Box>
    </Box>
  );

  return (
    <>
      {/* AppBar for mobile hamburger menu */}
      <AppBar position="fixed" sx={{ display: { xs: 'block', md: 'none' }, zIndex: 1201 }}>
        <Toolbar>
          <IconButton
            color="inherit"
            aria-label="open drawer"
            edge="start"
            onClick={() => setMobileOpen(true)}
            sx={{ mr: 2 }}
          >
            <MenuIcon />
          </IconButton>
          <Typography variant="h6" noWrap component="div">
            AQUATRON
          </Typography>
        </Toolbar>
      </AppBar>
      {/* Drawer for mobile */}
      <Drawer
        variant="temporary"
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        ModalProps={{ keepMounted: true }}
        sx={{
          display: { xs: 'block', md: 'none' },
          '& .MuiDrawer-paper': { boxSizing: 'border-box', width: 240 },
        }}
      >
        {drawerContent}
      </Drawer>
      {/* Permanent drawer for desktop (md and up only) */}
      <Box sx={{ display: { xs: 'none', md: 'block' } }}>
        <Drawer
          variant="permanent"
          sx={{
            '& .MuiDrawer-paper': { boxSizing: 'border-box', width: 240 },
          }}
          open
        >
          {drawerContent}
        </Drawer>
      </Box>
    </>
  );
};

export default Sidebar;
