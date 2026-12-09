const jwt = require('jsonwebtoken');
const pool = require('../db');

async function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({
      error: 'Please log in to continue.',
    });
  }

  let user;

  try {
    user = jwt.verify(token, process.env.JWT_SECRET);
  } catch (err) {
    return res.status(403).json({
      error: 'Your session has expired. Please log in again.',
    });
  }

  try {
    const [users] = await pool.query(
      `SELECT id, email, role, account_status
       FROM users
       WHERE id = ?`,
      [user.id]
    );

    if (users.length === 0) {
      return res.status(401).json({
        error: 'This account no longer exists.',
      });
    }

    const currentUser = users[0];

    if (currentUser.account_status !== 'active') {
      return res.status(403).json({
        error: 'Your account has been suspended.',
      });
    }

    if (currentUser.role !== user.role) {
      return res.status(403).json({
        error: 'Your permissions have changed. Please log in again.',
      });
    }

    req.user = currentUser;

    next();
  } catch (err) {
    console.error('Authentication error:', err.message);

    return res.status(500).json({
      error: 'Could not verify your account.',
    });
  }
}

module.exports = { authenticateToken };