const express = require('express');
const pool = require('../db');
const { authenticateToken } = require('../middleware/auth');
const { nowInThunderBay } = require('../utils/dates');
const stripe = require('../services/stripe');
const { recordPaidTicket } = require('../services/tickets');

const router = express.Router();

// Stripe won't take a card payment under 50 cents.
const MIN_AMOUNT_CENTS = 50;
// A checkout link stays open for 30 minutes, the shortest time Stripe allows.
const CHECKOUT_MINUTES = 30;
const SESSION_ID = /^cs_[A-Za-z0-9_]{1,250}$/;

function requireAttendee(req, res, next) {
  if (req.user.role !== 'attendee') {
    return res.status(403).json({ error: 'Only attendees can buy tickets' });
  }
  return next();
}

function requireStripe(req, res, next) {
  if (!stripe.isConfigured()) {
    return res.status(503).json({ error: 'Ticket sales are not set up yet. Please try again later.' });
  }
  return next();
}

// Where Stripe sends the attendee back to: the Whozin website.
function frontendUrl(req) {
  const candidate = process.env.FRONTEND_URL || req.get('origin') || 'http://localhost:5173';

  try {
    const url = new URL(candidate);
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.origin;
  } catch {
    // Fall through to the local default.
  }

  return 'http://localhost:5173';
}

// POST /api/payments/checkout/:eventId
// Starts a Stripe Checkout for one ticket and returns the payment page URL.
router.post('/checkout/:eventId', authenticateToken, requireAttendee, requireStripe, async (req, res) => {
  const eventId = Number(req.params.eventId);

  if (!Number.isSafeInteger(eventId) || eventId <= 0) {
    return res.status(400).json({ error: 'Invalid event ID' });
  }

  try {
    const [events] = await pool.query(
      `SELECT id, title, ticket_price, status, capacity,
              TIMESTAMP(event_date, event_time) <= ? AS has_started,
              (SELECT COUNT(*) FROM registrations r WHERE r.event_id = events.id) AS going_count,
              EXISTS(SELECT 1 FROM registrations r
                     WHERE r.event_id = events.id AND r.attendee_id = ?) AS already_registered
       FROM events
       WHERE id = ?`,
      [nowInThunderBay(), req.user.id, eventId]
    );

    if (events.length === 0) {
      return res.status(404).json({ error: 'Event not found' });
    }

    const event = events[0];
    // The price is always read from the database, never from the browser.
    const amountCents = Math.round(Number(event.ticket_price) * 100);

    if (event.status !== 'published') {
      return res.status(400).json({ error: 'Ticket sales are closed for this event' });
    }

    if (event.has_started) {
      return res.status(400).json({ error: 'This event has already started, so ticket sales are closed' });
    }

    if (!(amountCents > 0)) {
      return res.status(400).json({ error: 'This event is free, so you can register without paying' });
    }

    if (amountCents < MIN_AMOUNT_CENTS) {
      return res.status(400).json({ error: 'Online payment needs a ticket price of at least $0.50' });
    }

    if (Number(event.already_registered)) {
      return res.status(409).json({ error: 'You already have a ticket for this event' });
    }

    if (event.capacity !== null && Number(event.going_count) >= Number(event.capacity)) {
      return res.status(400).json({ error: 'This event is sold out' });
    }

    const eventUrl = `${frontendUrl(req)}/events/${eventId}`;

    const session = await stripe.createCheckoutSession({
      mode: 'payment',
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: 'cad',
            unit_amount: amountCents,
            product_data: { name: `Ticket: ${event.title}` },
          },
        },
      ],
      customer_email: req.user.email,
      client_reference_id: String(req.user.id),
      metadata: { event_id: String(eventId), attendee_id: String(req.user.id) },
      // Stripe fills in {CHECKOUT_SESSION_ID} so the event page can confirm the payment.
      success_url: `${eventUrl}?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${eventUrl}?checkout=cancelled`,
      expires_at: Math.floor(Date.now() / 1000) + CHECKOUT_MINUTES * 60 + 60,
    });

    return res.status(201).json({ url: session.url, sessionId: session.id });
  } catch (err) {
    if (err instanceof stripe.StripeError) {
      console.error('Stripe checkout error:', err.message);
      return res.status(502).json({ error: "We couldn't start the payment. Please try again." });
    }

    console.error('Checkout error:', err.message);
    return res.status(500).json({ error: 'Could not start the payment' });
  }
});

// POST /api/payments/confirm  { sessionId }
// Called by the event page when Stripe sends the attendee back. Asks Stripe
// whether the payment went through and, if so, saves the ticket.
router.post('/confirm', authenticateToken, requireAttendee, requireStripe, async (req, res) => {
  const sessionId = req.body?.sessionId;

  if (typeof sessionId !== 'string' || !SESSION_ID.test(sessionId)) {
    return res.status(400).json({ error: 'Invalid payment reference' });
  }

  try {
    const session = await stripe.getCheckoutSession(sessionId);

    if (session.metadata?.attendee_id !== String(req.user.id)) {
      return res.status(403).json({ error: 'This payment belongs to a different account' });
    }

    if (session.payment_status !== 'paid') {
      return res.status(402).json({ error: "Your payment hasn't gone through, so you haven't been charged" });
    }

    const result = await recordPaidTicket(session);

    if (result.status === 'invalid') {
      return res.status(400).json({ error: 'Invalid payment reference' });
    }

    if (result.status === 'refunded') {
      return res.status(409).json({ error: 'This ticket was refunded, so it is no longer valid' });
    }

    return res.status(result.status === 'created' ? 201 : 200).json({
      registered: true,
      eventId: result.eventId,
      amountPaid: result.amountPaid,
    });
  } catch (err) {
    if (err instanceof stripe.StripeError) {
      if (err.status === 404) {
        return res.status(404).json({ error: 'Payment not found' });
      }
      console.error('Stripe confirm error:', err.message);
      return res.status(502).json({ error: "We couldn't check your payment. Please refresh to try again." });
    }

    console.error('Confirm payment error:', err.message);
    return res.status(500).json({ error: 'Could not save your ticket' });
  }
});

// POST /api/payments/refund/:eventId
// Cancels the attendee's paid ticket and refunds it in full through Stripe.
// Allowed until the event starts, or any time if the event was cancelled.
router.post('/refund/:eventId', authenticateToken, requireAttendee, requireStripe, async (req, res) => {
  const eventId = Number(req.params.eventId);

  if (!Number.isSafeInteger(eventId) || eventId <= 0) {
    return res.status(400).json({ error: 'Invalid event ID' });
  }

  try {
    const [tickets] = await pool.query(
      `SELECT r.id, r.amount_paid, r.stripe_session_id, e.status,
              TIMESTAMP(e.event_date, e.event_time) <= ? AS has_started
       FROM registrations r
       JOIN events e ON e.id = r.event_id
       WHERE r.attendee_id = ? AND r.event_id = ?`,
      [nowInThunderBay(), req.user.id, eventId]
    );

    if (tickets.length === 0) {
      return res.status(404).json({ error: "You don't have a ticket for this event" });
    }

    const ticket = tickets[0];

    if (!(Number(ticket.amount_paid) > 0) || !ticket.stripe_session_id) {
      return res.status(400).json({ error: 'This registration is free, so there is nothing to refund' });
    }

    if (ticket.status !== 'cancelled' && ticket.has_started) {
      return res.status(400).json({ error: 'Refunds close when the event starts' });
    }

    // The payment to refund is the one behind the Checkout Session we saved.
    const session = await stripe.getCheckoutSession(ticket.stripe_session_id);

    if (!session.payment_intent) {
      console.error('Refund error: no payment for session', ticket.stripe_session_id);
      return res.status(502).json({ error: "We couldn't refund your ticket. Please try again." });
    }

    let refund = null;

    try {
      refund = await stripe.refundPayment(session.payment_intent, `refund-${ticket.stripe_session_id}`);
    } catch (err) {
      // Already refunded (e.g. from the Stripe dashboard): remove the ticket anyway.
      if (!(err instanceof stripe.StripeError && err.code === 'charge_already_refunded')) throw err;
    }

    // Only once Stripe has accepted the refund: keep a record of it, so the
    // payment can't be turned back into a ticket, then remove the ticket.
    const amountRefunded = refund ? Number(refund.amount) / 100 : Number(ticket.amount_paid);

    await pool.query(
      `INSERT IGNORE INTO refunded_payments (stripe_session_id, attendee_id, event_id, amount_refunded)
       VALUES (?, ?, ?, ?)`,
      [ticket.stripe_session_id, req.user.id, eventId, amountRefunded]
    );
    await pool.query('DELETE FROM registrations WHERE id = ?', [ticket.id]);

    return res.json({ refunded: true, amountRefunded });
  } catch (err) {
    if (err instanceof stripe.StripeError) {
      console.error('Stripe refund error:', err.message);
      return res.status(502).json({ error: "We couldn't refund your ticket. Please try again." });
    }

    console.error('Refund error:', err.message);
    return res.status(500).json({ error: 'Could not refund your ticket' });
  }
});

module.exports = router;
