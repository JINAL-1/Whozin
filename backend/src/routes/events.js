
const express = require('express');
const { body, validationResult } = require('express-validator');
const pool = require('../db');
const { authenticateToken } = require('../middleware/auth');
const { nowInThunderBay } = require('../utils/dates');

const router = express.Router();

// Get today's date in Thunder Bay
function getTodayDate() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  const year = parts.find((part) => part.type === 'year').value;
  const month = parts.find((part) => part.type === 'month').value;
  const day = parts.find((part) => part.type === 'day').value;

  return `${year}-${month}-${day}`;
}

// Validate Thunder Bay location text
function isThunderBayLocation(location) {
  return (
    typeof location === 'string' &&
    /\bThunder\s+Bay\b/i.test(location.trim())
  );
}

// Shared validation for creating and editing events
const eventValidation = [
  body('title')
    .isString()
    .bail()
    .trim()
    .notEmpty()
    .withMessage('Title is required'),

  body('description')
    .isString()
    .bail()
    .trim()
    .notEmpty()
    .withMessage('Description is required'),

  body('event_date')
    .isString()
    .bail()
    .isDate({ format: 'YYYY-MM-DD', strictMode: true })
    .withMessage('A valid event date is required (YYYY-MM-DD)')
    .bail()
    .custom((value) => {
      if (value < getTodayDate()) {
        throw new Error('Event date cannot be in the past');
      }

      return true;
    }),

  body('event_time')
    .isString()
    .bail()
    .matches(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/)
    .withMessage('A valid event time is required'),

  body('location')
    .isString()
    .bail()
    .trim()
    .notEmpty()
    .withMessage('Location is required')
    .bail()
    .custom((value) => {
      if (!isThunderBayLocation(value)) {
        throw new Error(
          'Events must be located in Thunder Bay, Ontario'
        );
      }

      return true;
    }),

  body('image_url')
    .optional({ values: 'falsy' })
    .isString()
    .bail()
    .isURL({
      protocols: ['http', 'https'],
      require_protocol: true,
    })
    .withMessage('Enter a valid HTTP or HTTPS image URL'),

  body('ticket_price')
    .optional()
    .isFloat({ min: 0, max: 10000 })
    .withMessage('Ticket price must be between $0 and $10,000')
    .bail()
    .custom((value) => {
      // Dollars and cents only, and at least Stripe's $0.50 minimum for paid events.
      if (!/^\d+(\.\d{1,2})?$/.test(String(value))) {
        throw new Error('Ticket price can have at most 2 decimal places');
      }

      const price = Number(value);

      if (price > 0 && price < 0.5) {
        throw new Error('Paid tickets must cost at least $0.50');
      }

      return true;
    }),

  body('capacity')
    .optional({ values: 'null' })
    .isInt({ min: 1 })
    .withMessage('Capacity must be at least 1'),
];

// POST /api/events - create an event
router.post(
  '/',
  authenticateToken,
  eventValidation,
  async (req, res) => {
    const errors = validationResult(req);

    if (!errors.isEmpty()) {
      return res.status(400).json({
        error: errors.array()[0].msg,
        errors: errors.array(),
      });
    }

    if (req.user.role !== 'organizer') {
      return res.status(403).json({
        error: 'Only organizers can create events',
      });
    }

    const {
      title,
      description,
      event_date,
      event_time,
      location,
      image_url,
      ticket_price = 0,
      capacity = null,
    } = req.body;

    try {
      const [result] = await pool.query(
        `INSERT INTO events
          (organizer_id, title, description, event_date, event_time,
           location, image_url, ticket_price, capacity)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          req.user.id,
          title,
          description,
          event_date,
          event_time,
          location,
          image_url || null,
          ticket_price,
          capacity,
        ]
      );

      return res.status(201).json({
        message: 'Event created successfully',
        eventId: result.insertId,
      });
    } catch (err) {
      console.error('Create event error:', err.message);

      return res.status(500).json({
        error: 'Could not create event',
      });
    }
  }
);


// GET /api/events/recommended
// Recommends upcoming events based on registration history.
router.get('/recommended', authenticateToken, async (req, res) => {
  if (req.user.role !== 'attendee') {
    return res.status(403).json({
      error: 'Only attendees can view recommendations',
    });
  }

  try {
    const [events] = await pool.query(
      `SELECT
         e.id,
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
         e.created_at,
         (
           SELECT COUNT(*)
           FROM registrations r
           JOIN events previous_event
             ON r.event_id = previous_event.id
           WHERE r.attendee_id = ?
             AND previous_event.organizer_id = e.organizer_id
             AND previous_event.status = 'published'
         ) AS relevance_score
       FROM events e
       WHERE e.status = 'published'
         AND TIMESTAMP(e.event_date, e.event_time) > ?
         AND NOT EXISTS (
           SELECT 1
           FROM registrations r
           WHERE r.attendee_id = ?
             AND r.event_id = e.id
         )
       ORDER BY relevance_score DESC,
                e.event_date ASC,
                e.event_time ASC
       LIMIT 12`,
      [req.user.id, nowInThunderBay(), req.user.id]
    );

    return res.json({ events });
  } catch (err) {
    console.error('Recommendation error:', err.message);
    return res.status(500).json({
      error: 'Could not retrieve recommended events',
    });
  }
});


// GET /api/events?keyword=&location= - search published events that haven't
// started yet, so finished events don't show up in search results
// GET /api/events?keyword=&location= - search published events
// that haven't started yet
router.get('/', async (req, res) => {
  const { keyword = '', location = '' } = req.query;

  try {
    const [events] = await pool.query(
      `SELECT id, organizer_id, title, description, event_date, event_time,
              location, image_url, ticket_price, capacity, status, created_at
       FROM events
       WHERE status = 'published'
         AND title LIKE ?
         AND location LIKE ?
         AND TIMESTAMP(event_date, event_time) > ?
       ORDER BY event_date ASC, event_time ASC`,
      [`%${keyword}%`, `%${location}%`, nowInThunderBay()]
    );

    return res.json({ events });
  } catch (err) {
    console.error('Search events error:', err.message);

    return res.status(500).json({
      error: 'Could not retrieve events',
    });
  }
});

// PUT /api/events/:id - edit an existing event
router.put(
  '/:id',
  authenticateToken,
  eventValidation,
  async (req, res) => {
    const errors = validationResult(req);

    if (!errors.isEmpty()) {
      return res.status(400).json({
        error: errors.array()[0].msg,
        errors: errors.array(),
      });
    }

    if (req.user.role !== 'organizer') {
      return res.status(403).json({
        error: 'Only organizers can edit events',
      });
    }

    const eventId = req.params.id;

    const {
      title,
      description,
      event_date,
      event_time,
      location,
      image_url,
      ticket_price = 0,
      capacity = null,
    } = req.body;

    try {
      // Check ownership, status and whether the event has started
      const [events] = await pool.query(
        `SELECT organizer_id,
                status,
                TIMESTAMP(event_date, event_time) <= ? AS has_started
         FROM events
         WHERE id = ?`,
        [nowInThunderBay(), eventId]
      );

      if (events.length === 0) {
        return res.status(404).json({
          error: 'Event not found',
        });
      }

      if (events[0].organizer_id !== req.user.id) {
        return res.status(403).json({
          error: 'You can only edit your own events',
        });
      }

      if (events[0].status !== 'published') {
        return res.status(400).json({
          error: 'Only published events can be edited',
        });
      }

      if (Number(events[0].has_started) === 1) {
        return res.status(400).json({
          error: 'Events that have already started cannot be edited',
        });
      }

      // Update the event in MySQL
      const [result] = await pool.query(
        `UPDATE events
         SET title = ?,
             description = ?,
             event_date = ?,
             event_time = ?,
             location = ?,
             image_url = ?,
             ticket_price = ?,
             capacity = ?
         WHERE id = ?
           AND organizer_id = ?
           AND status = 'published'
           AND TIMESTAMP(event_date, event_time) > ?`,
        [
          title,
          description,
          event_date,
          event_time,
          location,
          image_url || null,
          ticket_price,
          capacity,
          eventId,
          req.user.id,
          nowInThunderBay(),
        ]
      );

      if (result.affectedRows === 0) {
        return res.status(400).json({
          error: 'This event could not be updated',
        });
      }

      return res.json({
        message: 'Event updated successfully',
      });
    } catch (err) {
      console.error('Edit event error:', err.message);

      return res.status(500).json({
        error: 'Could not update event',
      });
    }
  }
);

// PATCH /api/events/:id/cancel - cancel an event
router.patch(
  '/:id/cancel',
  authenticateToken,
  async (req, res) => {
    if (req.user.role !== 'organizer') {
      return res.status(403).json({
        error: 'Only organizers can cancel events',
      });
    }

    const eventId = req.params.id;

    try {
      // Check ownership, status and whether the event has started
      const [events] = await pool.query(
        `SELECT organizer_id,
                status,
                TIMESTAMP(event_date, event_time) <= ? AS has_started
         FROM events
         WHERE id = ?`,
        [nowInThunderBay(), eventId]
      );

      if (events.length === 0) {
        return res.status(404).json({
          error: 'Event not found',
        });
      }

      if (events[0].organizer_id !== req.user.id) {
        return res.status(403).json({
          error: 'You can only cancel your own events',
        });
      }

      if (events[0].status !== 'published') {
        return res.status(400).json({
          error: 'Only published events can be cancelled',
        });
      }

      if (Number(events[0].has_started) === 1) {
        return res.status(400).json({
          error: 'Events that have already started cannot be cancelled',
        });
      }

      // Soft cancellation: keep the record but change its status
      const [result] = await pool.query(
        `UPDATE events
         SET status = 'cancelled'
         WHERE id = ?
           AND organizer_id = ?
           AND status = 'published'
           AND TIMESTAMP(event_date, event_time) > ?`,
        [eventId, req.user.id, nowInThunderBay()]
      );

      if (result.affectedRows === 0) {
        return res.status(400).json({
          error: 'This event could not be cancelled',
        });
      }

      return res.json({
        message: 'Event cancelled successfully',
      });
    } catch (err) {
      console.error('Cancel event error:', err.message);

      return res.status(500).json({
        error: 'Could not cancel event',
      });
    }
  }
);

// GET /api/events/mine - list events created by the logged-in organizer
router.get('/mine', authenticateToken, async (req, res) => {
  if (req.user.role !== 'organizer') {
    return res.status(403).json({
      error: 'Only organizers can view their events',
    });
  }

  try {
    const [events] = await pool.query(
      `SELECT id, organizer_id, title, description, event_date,
              event_time, location, image_url, ticket_price,
              capacity, status, created_at
       FROM events
       WHERE organizer_id = ?
       ORDER BY created_at DESC`,
      [req.user.id]
    );

    return res.json({ events });
  } catch (err) {
    console.error('My events error:', err.message);

    return res.status(500).json({
      error: 'Could not retrieve your events',
    });
  }
});

// GET /api/events/:id - one event, for the event page and shared links,
// with going_count (how many attendees are registered).
// Cancelled events are returned too.
// This route stays below /mine.
router.get('/:id', async (req, res) => {
  if (!/^[1-9]\d*$/.test(req.params.id)) {
    return res.status(404).json({
      error: 'Event not found',
    });
  }

  try {
    const [events] = await pool.query(
      `SELECT id, organizer_id, title, description, event_date, event_time,
              location, image_url, ticket_price, capacity, status, created_at,
              (SELECT COUNT(*) FROM registrations r
               WHERE r.event_id = events.id) AS going_count
       FROM events
       WHERE id = ?`,
      [Number(req.params.id)]
    );

    if (
      events.length === 0 ||
      events[0].status === 'archived'
    ) {
      return res.status(404).json({
        error: 'Event not found',
      });
    }


    const event = events[0];

    return res.json({
      event: {
        ...event,
        going_count: Number(event.going_count) || 0,
      },
    });
  } catch (err) {
    console.error('Get event error:', err.message);

    return res.status(500).json({
      error: 'Could not retrieve event',
    });
  }
});

module.exports = router;
