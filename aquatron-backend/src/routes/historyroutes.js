const express = require('express');
const router = express.Router();
// const TestLog = require('../models/HistoryLog'); // MongoDB (commented out)
const TestLog = require('../models/HistoryLog');
const historyLogService = require('../services/historyLogService');
const { authenticate } = require('../middleware/auth');

// TEST endpoint to check if logging works
router.post('/test-log', authenticate, async (req, res) => {
  try {
    console.log('🧪 Testing log creation for user:', req.user.id);
    const logId = await TestLog.create({
      deviceId: 'test-device-123',
      userId: req.user.id.toString(),
      action: 'Test Action',
      command: 0x99,
      parameters: { test: 'data' },
      timestamp: new Date()
    });
    console.log('✅ Test log created successfully! ID:', logId);
    res.json({ success: true, logId, message: 'Log created successfully' });
  } catch (error) {
    console.error('❌ Test log creation failed:', error.message);
    console.error('Error code:', error.code);
    console.error('Error number:', error.errno);
    console.error('Full error:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message,
      code: error.code,
      errno: error.errno
    });
  }
});

// TEST endpoint to see what's actually in the database (no auth for debugging)
router.get('/test-query-debug', async (req, res) => {
  try {
    const pool = require('../db/mysql');
    const [allRows] = await pool.query('SELECT id, device_id, user_id, action, transport_mode, timestamp FROM history_logs ORDER BY timestamp DESC LIMIT 10');
    console.log('🔍 Total rows in history_logs:', allRows.length);
    console.log('🔍 Sample rows:', allRows.slice(0, 3));
    
    const [distinctUsers] = await pool.query('SELECT DISTINCT user_id FROM history_logs');
    console.log('🔍 Distinct user IDs in logs:', distinctUsers);
    
    res.json({
      totalLogs: allRows.length,
      sampleLogs: allRows,
      distinctUserIds: distinctUsers
    });
  } catch (error) {
    console.error('❌ Query test failed:', error);
    res.status(500).json({ error: error.message });
  }
});

// TEST endpoint to fix NULL user_ids
router.post('/fix-null-users', async (req, res) => {
  try {
    const pool = require('../db/mysql');
    const userId = req.body.userId || 2;
    const [result] = await pool.query('UPDATE history_logs SET user_id = ? WHERE user_id IS NULL', [userId]);
    console.log('✅ Updated', result.affectedRows, 'rows to user_id:', userId);
    res.json({ 
      success: true, 
      affectedRows: result.affectedRows,
      message: `Updated ${result.affectedRows} logs to user_id: ${userId}`
    });
  } catch (error) {
    console.error('❌ Update failed:', error);
    res.status(500).json({ error: error.message });
  }
});

// TEST endpoint to see what's actually in the database
router.get('/test-query', authenticate, async (req, res) => {
  try {
    const pool = require('../db/mysql');
    const [allRows] = await pool.query('SELECT * FROM history_logs ORDER BY timestamp DESC LIMIT 10');
    console.log('🔍 Total rows in history_logs:', allRows.length);
    console.log('🔍 Sample rows:', allRows.slice(0, 3));
    
    const [userRows] = await pool.query('SELECT * FROM history_logs WHERE user_id = ? ORDER BY timestamp DESC LIMIT 10', [req.user.id]);
    console.log('🔍 Rows for user', req.user.id, ':', userRows.length);
    
    res.json({
      totalLogs: allRows.length,
      userLogs: userRows.length,
      sampleLogs: allRows.slice(0, 5),
      userSampleLogs: userRows.slice(0, 5)
    });
  } catch (error) {
    console.error('❌ Query test failed:', error);
    res.status(500).json({ error: error.message });
  }
});

// GET /api/history/user
router.get('/user', authenticate, async (req, res) => {
  try {
    console.log('🔍 GET /api/history/user called by user:', req.user.id, 'Query params:', req.query);
    
    const userId = req.user.id || req.user._id || req.user.userId;
    if (!userId) {
      console.log('❌ User ID missing from token:', req.user);
      return res.status(400).json({ message: 'User ID missing from token' });
    }

    // Parse query parameters for filtering
    const { action, transport, startDate, endDate, limit = 100 } = req.query;
    
    // Build filter object
    let filter = { user: userId };
    
    if (action) {
      filter.action = { $regex: action, $options: 'i' };
    }
    
    if (transport) {
      filter.transportMode = transport;
    }
    
    if (startDate || endDate) {
      filter.timestamp = {};
      if (startDate) filter.timestamp.$gte = new Date(startDate);
      if (endDate) filter.timestamp.$lte = new Date(endDate);
    }

    console.log('🔍 User history filter applied:', filter);

    // Fetch logs from MySQL
    const logs = await historyLogService.getUserHistoryLogs({
      userId,
      action,
      transport,
      startDate,
      endDate,
      limit
    });
    console.log('🔍 User logs found count:', logs.length, 'First 3 logs:', logs.slice(0, 3));
    res.json(logs);
  } catch (err) {
    console.error('❌ Error in /api/history/user:', err);
    res.status(500).json({ message: 'Failed to fetch history logs' });
  }
});

// GET /api/history/all - for admin users
router.get('/all', authenticate, async (req, res) => {
  try {
    console.log('🔍 GET /api/history/all called by user:', req.user.role, 'ID:', req.user.id, 'Query params:', req.query);
    
    // Regular users can only see their own logs; admins can see all logs
    const isAdmin = ['admin', 'superadmin'].includes(req.user.role);
    const currentUserId = req.user.id || req.user._id || req.user.userId;

    // Parse query parameters for filtering
    const { action, transport, startDate, endDate, userId, limit = 200 } = req.query;
    
    // Build filter object
    let filter = {};
    
    // If not admin, restrict to user's own logs
    if (!isAdmin) {
      filter.user = currentUserId;
    } else if (userId) {
      // Admins can filter by specific userId
      filter.user = userId;
    }
    
    if (startDate || endDate) {
      filter.timestamp = {};
      if (startDate) filter.timestamp.$gte = new Date(startDate);
      if (endDate) filter.timestamp.$lte = new Date(endDate);
    }

    console.log('🔍 Filter applied:', filter);

    // Fetch all logs from MySQL
    const logs = await historyLogService.getAllHistoryLogs({
      action,
      transport,
      userId: isAdmin ? (userId || undefined) : currentUserId, // Admins see all unless filtering by userId
      startDate,
      endDate,
      limit
    });
    console.log('🔍 Found logs count:', logs.length, 'IsAdmin:', isAdmin, 'UserId filter:', isAdmin ? (userId || 'ALL') : currentUserId, 'First 3 logs:', logs.slice(0, 3));
    res.json(logs);
  } catch (err) {
    console.error('❌ Error in /api/history/all:', err);
    res.status(500).json({ message: 'Failed to fetch all history logs' });
  }
});

// GET /api/history/user/:userId - for specific user logs
router.get('/user/:userId', authenticate, async (req, res) => {
  try {
    // Users can only view their own logs; admins can view any user's logs
    const requestedUserId = req.params.userId;
    const currentUserId = req.user.id || req.user._id || req.user.userId;
    
    if (!['admin', 'superadmin'].includes(req.user.role) && requestedUserId !== currentUserId) {
      return res.status(403).json({ message: 'Access denied. You can only view your own logs.' });
    }

    // Parse query parameters for filtering
    const { action, transport, startDate, endDate, limit = 100 } = req.query;
    
    // Build filter object
    let filter = { user: requestedUserId };
    
    if (action) {
      filter.action = { $regex: action, $options: 'i' };
    }
    
    if (transport) {
      filter.transportMode = transport;
    }
    
    if (startDate || endDate) {
      filter.timestamp = {};
      if (startDate) filter.timestamp.$gte = new Date(startDate);
      if (endDate) filter.timestamp.$lte = new Date(endDate);
    }

    // Fetch logs for the specific user from MySQL
    const logs = await historyLogService.getUserHistoryLogs({
      userId: requestedUserId,
      action,
      transport,
      startDate,
      endDate,
      limit
    });
    res.json(logs);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to fetch user history logs' });
  }
});

// GET /api/history/stats - for statistics
router.get('/stats', authenticate, async (req, res) => {
  try {
    // Regular users see their own stats; admins see global stats
    const isAdmin = ['admin', 'superadmin'].includes(req.user.role);
    const currentUserId = req.user.id || req.user._id || req.user.userId;

    const { startDate, endDate } = req.query;
    
    // Build date filter
    let dateFilter = {};
    if (startDate || endDate) {
      dateFilter.timestamp = {};
      if (startDate) dateFilter.timestamp.$gte = new Date(startDate);
      if (endDate) dateFilter.timestamp.$lte = new Date(endDate);
    }

    // Add user filter for non-admin users
    if (!isAdmin) {
      dateFilter.user = currentUserId;
    }

    // Get statistics
    const stats = await TestLog.aggregate([
      { $match: dateFilter },
      {
        $group: {
          _id: null,
          totalLogs: { $sum: 1 },
          totalUsers: { $addToSet: '$user' },
          actions: { $addToSet: '$action' },
          transportModes: { $addToSet: '$transportMode' },
          avgElementCount: { $avg: '$elementCount' },
          avgTotalQuantity: { $avg: '$totalQuantity' }
        }
      },
      {
        $project: {
          _id: 0,
          totalLogs: 1,
          uniqueUsers: { $size: '$totalUsers' },
          actions: 1,
          transportModes: 1,
          avgElementCount: { $round: ['$avgElementCount', 2] },
          avgTotalQuantity: { $round: ['$avgTotalQuantity', 2] }
        }
      }
    ]);

    res.json(stats[0] || {});
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to fetch history statistics' });
  }
});

module.exports = router;
