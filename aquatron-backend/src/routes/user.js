const express = require('express');
const { authenticate, authorize } = require('../middleware/auth');
const { getUsers, updateUser, deleteUser, createUser } = require('../controllers/userController');
const router = express.Router();

// Get all users (admin only)
router.get('/', authenticate, authorize(['superadmin', 'admin']), getUsers);


// Get current user's own info
router.get('/me', authenticate, async (req, res, next) => {
		try {
			const user = await require('../models/User').findById(req.user.id);
			if (!user) return res.status(404).json({ message: 'User not found' });
			const { password, ...userNoPassword } = user;
			res.json(userNoPassword);
		} catch (err) { next(err); }
});
router.post('/', authenticate, authorize(['superadmin', 'admin']), createUser);
router.put('/:id', authenticate, authorize(['superadmin', 'admin']), updateUser);
router.delete('/:id', authenticate, authorize(['superadmin']), deleteUser);

module.exports = router;
