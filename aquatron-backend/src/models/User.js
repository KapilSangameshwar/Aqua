
// Mongoose model commented out for SQL migration
// const mongoose = require("mongoose");
// const userSchema = new mongoose.Schema({
//   username: String,
//   email: String,
//   password: String,
//   role: String,
//   active: { type: Boolean, default: true },
// });
// module.exports = mongoose.model("User", userSchema);

// MySQL version: Export SQL helpers (example)
const pool = require('../db/mysql');

const User = {
  async findById(id) {
    const [rows] = await pool.query('SELECT * FROM users WHERE id = ?', [id]);
    return rows[0];
  },
  async findByEmail(email) {
    const [rows] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
    return rows[0];
  },
  async getAll() {
    const [rows] = await pool.query('SELECT * FROM users');
    return rows;
  },
  async create({ username, email, password, role }) {
    const [result] = await pool.query(
      'INSERT INTO users (username, email, password, role) VALUES (?, ?, ?, ?)',
      [username, email, password, role]
    );
    return result.insertId;
  },
  async updateById(id, update) {
    const fields = Object.keys(update);
    const values = Object.values(update);
    if (fields.length === 0) return null;
    const setClause = fields.map(f => `${f} = ?`).join(', ');
    await pool.query(`UPDATE users SET ${setClause} WHERE id = ?`, [...values, id]);
    return this.findById(id);
  },
  async deleteById(id) {
    const [result] = await pool.query('DELETE FROM users WHERE id = ?', [id]);
    return result.affectedRows > 0;
  },
};

module.exports = User;
