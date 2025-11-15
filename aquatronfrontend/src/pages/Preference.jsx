
import React, { useEffect, useState } from 'react';
import { Box, Typography, Paper, Button, TextField, Stack, Alert } from '@mui/material';
import ThemeSwitcher from '../components/ThemeSwitcher';
import api from '../services/api';
import { useAuth } from '../auth/AuthContext';

const Preference = ({ mode, setMode }) => {
  const { token } = useAuth();
  const [user, setUser] = useState(null);
  const [edit, setEdit] = useState(false);
  const [form, setForm] = useState({ username: '', email: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    // Fetch current user info from backend
    async function fetchUser() {
      try {
        setLoading(true);
        setError('');
  const res = await api.get('/users/me');
        setUser(res.data);
        setForm({ username: res.data.username, email: res.data.email });
      } catch (e) {
        setError('Failed to load user info');
      } finally {
        setLoading(false);
      }
    }
    fetchUser();
  }, []);

  const handleEdit = () => {
    setEdit(true);
    setSuccess('');
    setError('');
  };

  const handleCancel = () => {
    setEdit(false);
    setForm({ username: user.username, email: user.email });
    setError('');
    setSuccess('');
  };

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleSave = async () => {
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      const res = await api.put(`/user/${user._id}`, {
        username: form.username,
        email: form.email,
      });
      setUser(res.data);
      setEdit(false);
      setSuccess('Profile updated!');
    } catch (e) {
      setError(e?.response?.data?.message || 'Update failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box sx={{ maxWidth: 500, mx: 'auto', mt: 4 }}>
      <Paper sx={{ p: 3, mb: 3 }}>
        <Typography variant="h5" gutterBottom>Preferences</Typography>
        <Typography variant="subtitle1" sx={{ mb: 2 }}>User Info</Typography>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {success && <Alert severity="success" sx={{ mb: 2 }}>{success}</Alert>}
        {user && !edit && (
          <>
            <Typography><b>Username:</b> {user.username}</Typography>
            <Typography><b>Email:</b> {user.email}</Typography>
            <Typography><b>Role:</b> {user.role}</Typography>
            <Button sx={{ mt: 2 }} variant="outlined" onClick={handleEdit}>Edit</Button>
          </>
        )}
        {user && edit && (
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField label="Username" name="username" value={form.username} onChange={handleChange} fullWidth />
            <TextField label="Email" name="email" value={form.email} onChange={handleChange} fullWidth />
            <Stack direction="row" spacing={2}>
              <Button variant="contained" onClick={handleSave} disabled={loading}>Save</Button>
              <Button variant="outlined" onClick={handleCancel} disabled={loading}>Cancel</Button>
            </Stack>
          </Stack>
        )}
      </Paper>
      <Paper sx={{ p: 3 }}>
        <Typography variant="subtitle1" sx={{ mb: 2 }}>Appearance</Typography>
        <ThemeSwitcher
          initialTheme={mode}
          onThemeChange={setMode}
          mode={mode}
        />
      </Paper>
    </Box>
  );
};

export default Preference;
