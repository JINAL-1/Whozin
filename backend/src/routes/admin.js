const express = require('express');
const pool = require('../db');
const { authenticateToken } = require('../middleware/auth');
const { requireAdmin } = require('../middleware/admin');
const { nowInThunderBay } = require('../utils/dates');

const router = express.Router();

router.use(authenticateToken, requireAdmin);

// Validate database IDs.
function readId(req, res) {
  const id = Number(req.params.id);

  if (!Number.isSafeInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid ID' });
    return null;
  }

  return id;
}

// GET /api/admin/users
router.get('/users', async (req, res) => {
  try {
    const [users] = await pool.query(
      `SELECT id, email, role, account_status, created_at
       FROM users
       ORDER BY created_at DESC`
    );

    return res.json({ users });
  } catch (err) {
    console.error('Admin users error:', err.message);

    return res.status(500).json({
      error: 'Could not retrieve users',
    });
  }
});

// PATCH /api/admin/users/:id/suspend
router.patch('/users/:id/suspend', async (req, res) => {
  const id = readId(req, res);
  if (id === null) return;

  try {
    const [result] = await pool.query(
      `UPDATE users
       SET account_status = 'suspended'
       WHERE id = ?
         AND role != 'admin'
         AND account_status = 'active'`,
      [id]
    );

    if (result.affectedRows === 0) {
      return res.status(409).json({
        error: 'This account cannot be suspended',
      });
    }

    return res.json({
      message: 'Account suspended successfully',
    });
  } catch (err) {
    console.error('Suspend account error:', err.message);

    return res.status(500).json({
      error: 'Could not suspend account',
    });
  }
});

// PATCH /api/admin/users/:id/restore
router.patch('/users/:id/restore', async (req, res) => {
  const id = readId(req, res);
  if (id === null) return;

  try {
    const [result] = await pool.query(
      `UPDATE users
       SET account_status = 'active'
       WHERE id = ?
         AND role != 'admin'
         AND account_status = 'suspended'`,
      [id]
    );

    if (result.affectedRows === 0) {
      return res.status(409).json({
        error: 'This account cannot be restored',
      });
    }

    return res.json({
      message: 'Account restored successfully',
    });
  } catch (err) {
    console.error('Restore account error:', err.message);

    return res.status(500).json({
      error: 'Could not restore account',
    });
  }
});

// GET /api/admin/events
router.get('/events', async (req, res) => {
  try {
    const [events] = await pool.query(
      `SELECT e.*, u.email AS organizer_email,
              u.account_status AS organizer_status,
              (
                SELECT COUNT(*)
                FROM registrations r
                WHERE r.event_id = e.id
              ) AS registration_count
       FROM events e
       JOIN users u ON e.organizer_id = u.id
       ORDER BY e.created_at DESC`
    );

    return res.json({ events });
  } catch (err) {
    console.error('Admin events error:', err.message);

    return res.status(500).json({
      error: 'Could not retrieve events',
    });
  }
});

// PATCH /api/admin/events/:id/archive
router.patch('/events/:id/archive', async (req, res) => {
  const id = readId(req, res);
  if (id === null) return;

  try {
    const [result] = await pool.query(
      `UPDATE events
       SET status = 'archived'
       WHERE id = ?
         AND status = 'published'`,
      [id]
    );

    if (result.affectedRows === 0) {
      return res.status(409).json({
        error: 'This event cannot be archived',
      });
    }

    return res.json({
      message: 'Event archived successfully',
    });
  } catch (err) {
    console.error('Archive event error:', err.message);

    return res.status(500).json({
      error: 'Could not archive event',
    });
  }
});

// PATCH /api/admin/events/:id/restore
router.patch('/events/:id/restore', async (req, res) => {
  const id = readId(req, res);
  if (id === null) return;

  try {
    const [result] = await pool.query(
      `UPDATE events e
       JOIN users u ON e.organizer_id = u.id
       SET e.status = 'published'
       WHERE e.id = ?
         AND e.status = 'archived'
         AND u.account_status = 'active'
         AND TIMESTAMP(e.event_date, e.event_time) > ?`,
      [id, nowInThunderBay()]
    );

    if (result.affectedRows === 0) {
      return res.status(409).json({
        error: 'This event cannot be restored',
      });
    }

    return res.json({
      message: 'Event restored successfully',
    });
  } catch (err) {
    console.error('Restore event error:', err.message);

    return res.status(500).json({
      error: 'Could not restore event',
    });
  }
});

// GET /api/admin/events/:id/registrations
router.get('/events/:id/registrations', async (req, res) => {
  const id = readId(req, res);
  if (id === null) return;

  try {
    const [registrations] = await pool.query(
      `SELECT r.id AS registration_id,
              r.event_id,
              r.attendee_id,
              r.registered_at,
              r.amount_paid,
              u.email AS attendee_email,
              e.ticket_price AS current_event_price
       FROM registrations r
       JOIN users u ON r.attendee_id = u.id
       JOIN events e ON r.event_id = e.id
       WHERE r.event_id = ?
       ORDER BY r.registered_at DESC`,
      [id]
    );

    return res.json({ registrations });
  } catch (err) {
    console.error('Admin registrations error:', err.message);

    return res.status(500).json({
      error: 'Could not retrieve event registrations',
    });
  }
});

module.exports = router;