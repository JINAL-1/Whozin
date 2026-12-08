const crypto = require('crypto');
const { recordPaidTicket } = require('../services/tickets');

// Stripe signs each webhook so we know it really came from Stripe.
// A signature older than 5 minutes is refused, so an old message can't be replayed.
const TOLERANCE_SECONDS = 5 * 60;

// Events that mean a Checkout was paid. async_payment_succeeded covers
// payment methods that are confirmed a little after checkout.
const PAID_EVENTS = new Set(['checkout.session.completed', 'checkout.session.async_payment_succeeded']);

// Checks the Stripe-Signature header ("t=<timestamp>,v1=<signature>,...")
// against the raw request body, the same way Stripe's own libraries do.
function isValidSignature(rawBody, header, secret, now = Date.now()) {
  if (typeof header !== 'string' || !Buffer.isBuffer(rawBody)) return false;

  const parts = header.split(',').map((part) => part.split('='));
  const timestamp = Number(parts.find(([key]) => key === 't')?.[1]);
  const signatures = parts.filter(([key]) => key === 'v1').map(([, value]) => value);

  if (!Number.isFinite(timestamp) || signatures.length === 0) return false;
  if (Math.abs(now / 1000 - timestamp) > TOLERANCE_SECONDS) return false;

  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody.toString('utf8')}`)
    .digest();

  return signatures.some((signature) => {
    const given = Buffer.from(signature || '', 'hex');
    return given.length === expected.length && crypto.timingSafeEqual(given, expected);
  });
}

// POST /api/payments/webhook
// Stripe calls this when a payment completes. It saves the ticket even if the
// attendee closed the tab before Stripe sent them back to Whozin.
async function stripeWebhook(req, res) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!secret) {
    return res.status(503).json({ error: 'Webhook is not set up' });
  }

  if (!isValidSignature(req.body, req.get('stripe-signature'), secret)) {
    return res.status(400).json({ error: 'Invalid signature' });
  }

  let event;

  try {
    event = JSON.parse(req.body.toString('utf8'));
  } catch {
    return res.status(400).json({ error: 'Invalid payload' });
  }

  if (!PAID_EVENTS.has(event.type)) {
    // Other events are fine to receive; there is nothing to do for them.
    return res.json({ received: true });
  }

  try {
    const result = await recordPaidTicket(event.data?.object ?? {});
    return res.json({ received: true, ticket: result.status });
  } catch (err) {
    // A 500 makes Stripe try again later, so a database hiccup doesn't lose the ticket.
    console.error('Stripe webhook error:', err.message);
    return res.status(500).json({ error: 'Could not save the ticket' });
  }
}

module.exports = { stripeWebhook, isValidSignature };
