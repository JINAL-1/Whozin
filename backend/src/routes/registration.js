
const express = require('express');
const pool = require('../db');
const { authenticateToken } = require('../middleware/auth');
const { nowInThunderBay } = require('../utils/dates');

const router = express.Router();

// GET /api/registrations/mine
// Returns the logged-in attendee's registered events.
router.get('/mine', authenticateToken, async (req, res) => {
  if (req.user.role !== 'attendee') {
    return res.status(403).json({
      error: 'Only attendees can view their registrations',
    });
  }

  try {
    const [registrations] = await pool.query(
      `SELECT
         r.id AS registration_id,
         r.registered_at,
         r.amount_paid,
         e.id,
         e.id AS event_id,
         e.organizer_id,
         e.title,
         e.description,
         e.event_date,
         e.event_time,
         e.location,
         e.image_url,
         e.ticket_price,
         e.capacity,
         e.status,
         CASE
          WHEN e.status = 'archived' THEN 'archived'
          WHEN e.status = 'cancelled' THEN 'cancelled'
          WHEN TIMESTAMP(e.event_date, e.event_time) <= ?
           THEN 'past'
          ELSE 'upcoming'
       END AS registration_status
       FROM registrations r
       JOIN events e ON r.event_id = e.id
       WHERE r.attendee_id = ?
       ORDER BY e.event_date ASC, e.event_time ASC`,
      [nowInThunderBay(), req.user.id]
    );

    return res.json({ registrations });
  } catch (err) {
    console.error('Registration history error:', err.message);
    return res.status(500).json({
      error: 'Could not retrieve your registrations',
    });
  }
});


// GET /api/registrations/:eventId/ticket
// Returns ticket details for the logged-in attendee.
router.get('/:eventId/ticket', authenticateToken, async (req, res) => {
  if (req.user.role !== 'attendee') {
    return res.status(403).json({
      error: 'Only attendees can retrieve tickets',
    });
  }

  const eventId = Number(req.params.eventId);

  if (!Number.isSafeInteger(eventId) || eventId <= 0) {
    return res.status(400).json({
      error: 'Invalid event ID',
    });
  }

  try {
    const [rows] = await pool.query(
      `SELECT
         r.id AS registration_id,
         r.registered_at,
         r.amount_paid,
         e.id AS event_id,
         e.title,
         e.event_date,
         e.event_time,
         e.location,
         e.ticket_price,
         e.status
       FROM registrations r
       JOIN events e ON r.event_id = e.id
       WHERE r.attendee_id = ?
         AND r.event_id = ?`,
      [req.user.id, eventId]
    );

    if (rows.length === 0) {
      return res.status(404).json({
        error: 'Ticket not found',
      });
    }

    const ticket = rows[0];

    if (ticket.status === 'archived') {
      return res.status(409).json({
        error: 'This event is temporarily unavailable',
      });
    }

    if (ticket.status === 'cancelled') {
      return res.status(400).json({
        error: 'This event has been cancelled',
      });
    }

    if (
      Number(ticket.ticket_price) > 0 &&
      !(Number(ticket.amount_paid) > 0)
    ) {
      return res.status(403).json({
        error: 'Payment has not been verified',
      });
    }

    return res.json({
      ticket: {
        ...ticket,
        ticket_code: `WHZ-${String(
          ticket.registration_id
        ).padStart(6, '0')}`,
        ticket_type: Number(ticket.amount_paid) > 0
        ? 'paid'
        : 'free',
      },
    });
  } catch (err) {
    console.error('Ticket retrieval error:', err.message);
    return res.status(500).json({
      error: 'Could not retrieve ticket',
    });
  }
});


// POST /api/registrations/:eventId
router.post('/:eventId', authenticateToken, async (req, res) => {
  if (req.user.role !== 'attendee') {
    return res.status(403).json({
      error: 'Only attendees can register for events',
    });
  }

  const eventId = Number(req.params.eventId);

  if (!Number.isSafeInteger(eventId) || eventId <= 0) {
    return res.status(400).json({ error: 'Invalid event ID' });
  }

  try {
    // Find event in database
    const [events] = await pool.query(
      `SELECT id, ticket_price, status,
              TIMESTAMP(event_date, event_time) <= ? AS has_started
       FROM events
       WHERE id = ?`,
      [nowInThunderBay(), eventId]
    );

    if (events.length === 0) {
      return res.status(404).json({ error: 'Event not found' });
    }

    const event = events[0];

    // Block cancelled events
    if (event.status !== 'published') {
      return res.status(400).json({
        error: 'Registration is closed for this event',
      });
    }

    // Block events that have already started
    if (event.has_started) {
      return res.status(400).json({
        error: 'This event has already started, so registration is closed',
      });
    }

    // Block paid events
    if (Number(event.ticket_price) !== 0) {
      return res.status(400).json({
        error: 'Free registration is only available for free events',
      });
    }

    // Save registration in MySQL
    const [result] = await pool.query(
      `INSERT INTO registrations (attendee_id, event_id)
       VALUES (?, ?)`,
      [req.user.id, eventId]
    );

    return res.status(201).json({
      message: 'Registration successful!',
      registrationId: result.insertId,
      eventId,
    });
  } catch (err) {
    // MySQL unique constraint blocks duplicate registrations
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        error: 'You are already registered for this event',
      });
    }

    console.error('Registration error:', err.message);
    return res.status(500).json({
      error: 'Could not register for event',
    });
  }
});

// Checks the :eventId in the URL. Returns the id, or null after sending a 400.
function readEventId(req, res) {
  const eventId = Number(req.params.eventId);

  if (!Number.isSafeInteger(eventId) || eventId <= 0) {
    res.status(400).json({ error: 'Invalid event ID' });
    return null;
  }

  return eventId;
}

// GET /api/registrations/:eventId - is the logged-in attendee registered?
// Lets the event page remember a registration after a refresh.
router.get('/:eventId', authenticateToken, async (req, res) => {
  const eventId = readEventId(req, res);
  if (eventId === null) return undefined;

  try {
    const [rows] = await pool.query(
      'SELECT id, amount_paid FROM registrations WHERE attendee_id = ? AND event_id = ?',
      [req.user.id, eventId]
    );

    // paid: the attendee bought a ticket, so the page shows it instead of a Cancel button.
    return res.json({
      registered: rows.length > 0,
      paid: rows.length > 0 && Number(rows[0].amount_paid) > 0,
    });
  } catch (err) {
    console.error('Registration status error:', err.message);
    return res.status(500).json({ error: 'Could not check your registration' });
  }
});

// DELETE /api/registrations/:eventId - cancel the logged-in attendee's registration
router.delete('/:eventId', authenticateToken, async (req, res) => {
  const eventId = readEventId(req, res);
  if (eventId === null) return undefined;

  try {
    // Only free registrations can be cancelled here. Paid tickets are
    // cancelled through POST /api/payments/refund/:eventId, which refunds them.
    const [result] = await pool.query(
      'DELETE FROM registrations WHERE attendee_id = ? AND event_id = ? AND amount_paid = 0',
      [req.user.id, eventId]
    );

    if (result.affectedRows === 0) {
      const [paid] = await pool.query(
        'SELECT id FROM registrations WHERE attendee_id = ? AND event_id = ?',
        [req.user.id, eventId]
      );

      if (paid.length > 0) {
        return res.status(400).json({
          error: 'This is a paid ticket. Cancel it with a refund instead.',
        });
      }

      return res.status(404).json({ error: 'You are not registered for this event' });
    }

    return res.json({ message: 'Your registration was cancelled.' });
  } catch (err) {
    console.error('Cancel registration error:', err.message);
    return res.status(500).json({ error: 'Could not cancel your registration' });
  }
});

module.exports = router;
