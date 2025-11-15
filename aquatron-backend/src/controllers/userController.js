
const User = require('../models/User');


exports.getUsers = async (req, res, next) => {
  try {
    const users = await User.getAll();
    // Remove password field from each user
    const usersNoPassword = users.map(u => {
      const { password, ...rest } = u;
      return rest;
    });
    res.json(usersNoPassword);
  } catch (err) { next(err); }
};


exports.updateUser = async (req, res, next) => {
  try {
    console.log('🔍 Updating user ID:', req.params.id, 'Body:', req.body);
    // Prevent changing superadmin's role or active status
    const userToUpdate = await User.findById(req.params.id);
    console.log('🔍 User found:', userToUpdate ? 'Yes' : 'No', userToUpdate);
    if (!userToUpdate) return res.status(404).json({ message: 'User not found' });
    if (userToUpdate.role === 'superadmin' && (req.body.role !== undefined || req.body.active !== undefined)) {
      return res.status(403).json({ message: 'Cannot change role or active status of superadmin.' });
    }
    const update = {};
    if (req.body.role !== undefined) update.role = req.body.role;
    if (req.body.active !== undefined) update.active = req.body.active;
    if (req.body.email !== undefined) update.email = req.body.email;
    // Add more fields as needed
    const updated = await User.updateById(req.params.id, update);
    const { password, ...userNoPassword } = updated;
    res.json(userNoPassword);
  } catch (err) { next(err); }
};


exports.deleteUser = async (req, res, next) => {
  try {
    const deleted = await User.deleteById(req.params.id);
    if (!deleted) return res.status(404).json({ message: 'User not found' });
    res.json({ message: 'User deleted' });
  } catch (err) { next(err); }
};


exports.createUser = async (req, res, next) => {
  try {
    const { username, email, password, role } = req.body;
    // Check if user already exists
    const userExists = await User.findByEmailOrUsername(email, username);
    if (userExists) {
      return res.status(400).json({ message: "User already exists" });
    }
    // Role restrictions
    if (req.user.role === 'admin' && role === 'superadmin') {
      return res.status(403).json({ message: "Admins cannot create superadmin users" });
    }
    const userId = await User.create({ username, email, password, role });
    res.status(201).json({ message: "User created successfully", user: { id: userId, username, email, role, active: true } });
  } catch (err) { 
    next(err); 
  }
};
