
const TestLog = require('../models/HistoryLog');

exports.getUserLogs = async (req, res) => {
  try {
    const logs = await TestLog.findByUserId(req.user.id);
    res.status(200).json(logs);
  } catch (err) {
    res.status(500).json({ message: 'Failed to fetch logs', error: err.message });
  }
};

exports.getAllLogs = async (req, res) => {
  try {
    // Regular users can only see their own logs; admins can see all logs
    const isAdmin = ['admin', 'superadmin'].includes(req.user.role);
    
    let logs;
    if (isAdmin) {
      logs = await TestLog.getAll();
    } else {
      logs = await TestLog.findByUserId(req.user.id);
    }
    
    res.status(200).json(logs);
  } catch (err) {
    res.status(500).json({ message: 'Failed to fetch all logs', error: err.message });
  }
};
