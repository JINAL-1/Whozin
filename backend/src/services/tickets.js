const pool = require('../db');

// Saves a paid ticket from a Stripe Checkout Session as a registration.
// Safe to call more than once for the same payment: the success page and the
// Stripe webhook can both report it, and only the first one saves a row.
async function recordPaidTicket(session) {
  if (session.payment_status !== 'paid') {
    return { status: 'unpaid' };
  }

  const attendeeId = Number(session.metadata?.attendee_id);
  const eventId = Number(session.metadata?.event_id);

  if (!Number.isSafeInteger(attendeeId) || attendeeId <= 0 || !Number.isSafeInteger(eventId) || eventId <= 0) {
    return { status: 'invalid' };
  }

  // Stripe sends amounts in cents.
  const amountPaid = Number(session.amount_total) / 100;

  // Stripe still calls a refunded checkout "paid", so a refunded payment
  // must never become a ticket again (e.g. from the Back button or a webhook retry).
  const [refunds] = await pool.query(
    'SELECT stripe_session_id FROM refunded_payments WHERE stripe_session_id = ?',
    [session.id]
  );

  if (refunds.length > 0) {
    return { status: 'refunded', attendeeId, eventId, amountPaid };
  }

  try {
    await pool.query(
      `INSERT INTO registrations (attendee_id, event_id, amount_paid, stripe_session_id)
       VALUES (?, ?, ?, ?)`,
      [attendeeId, eventId, amountPaid, session.id]
    );

    return { status: 'created', attendeeId, eventId, amountPaid };
  } catch (err) {
    // Already saved, by the webhook or an earlier visit to the success page.
    if (err.code === 'ER_DUP_ENTRY') {
      return { status: 'exists', attendeeId, eventId, amountPaid };
    }

    throw err;
  }
}

module.exports = { recordPaidTicket };
