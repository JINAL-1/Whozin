const crypto = require('crypto');
const request = require('supertest');

// Replace the MySQL pool so these tests run without a database.
jest.mock('../src/db', () => ({ query: jest.fn() }));

const pool = require('../src/db');
const app = require('../src/app');
const { isValidSignature } = require('../src/routes/stripeWebhook');

const SECRET = 'whsec_test_secret';

const paidSession = {
  id: 'cs_test_abc123',
  object: 'checkout.session',
  payment_status: 'paid',
  amount_total: 2000,
  metadata: { event_id: '7', attendee_id: '5' },
};

const eventOf = (type, object = paidSession) => JSON.stringify({ id: 'evt_1', type, data: { object } });

// Signs a body the way Stripe does: HMAC-SHA256 of "<timestamp>.<body>".
function sign(body, { secret = SECRET, timestamp = Math.floor(Date.now() / 1000) } = {}) {
  const signature = crypto.createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
  return `t=${timestamp},v1=${signature}`;
}

const send = (body, signature = sign(body)) =>
  request(app)
    .post('/api/payments/webhook')
    .set('Content-Type', 'application/json')
    .set('Stripe-Signature', signature)
    .send(body);

beforeEach(() => {
  pool.query.mockReset();
  process.env.STRIPE_WEBHOOK_SECRET = SECRET;
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  console.error.mockRestore();
});

describe('POST /api/payments/webhook', () => {
  it('saves the ticket when Stripe reports a completed checkout', async () => {
    pool.query.mockResolvedValueOnce([[]]); // not refunded
    pool.query.mockResolvedValueOnce([{ insertId: 12 }]);

    const res = await send(eventOf('checkout.session.completed'));

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ received: true, ticket: 'created' });
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO registrations'),
      [5, 7, 20, 'cs_test_abc123']
    );
  });

  it('also saves the ticket for a payment confirmed after checkout', async () => {
    pool.query.mockResolvedValueOnce([[]]); // not refunded
    pool.query.mockResolvedValueOnce([{ insertId: 12 }]);

    const res = await send(eventOf('checkout.session.async_payment_succeeded'));

    expect(res.body.ticket).toBe('created');
  });

  it('does nothing when the ticket was already saved by the success page', async () => {
    pool.query.mockResolvedValueOnce([[]]); // not refunded
    pool.query.mockRejectedValueOnce(Object.assign(new Error('Duplicate entry'), { code: 'ER_DUP_ENTRY' }));

    const res = await send(eventOf('checkout.session.completed'));

    expect(res.status).toBe(200);
    expect(res.body.ticket).toBe('exists');
  });

  it("doesn't turn a refunded payment back into a ticket", async () => {
    pool.query.mockResolvedValueOnce([[{ stripe_session_id: 'cs_test_abc123' }]]);

    const res = await send(eventOf('checkout.session.completed'));

    expect(res.status).toBe(200);
    expect(res.body.ticket).toBe('refunded');
    expect(pool.query).toHaveBeenCalledTimes(1);
  });

  it("doesn't save a ticket for a checkout that isn't paid yet", async () => {
    const res = await send(eventOf('checkout.session.completed', { ...paidSession, payment_status: 'unpaid' }));

    expect(res.status).toBe(200);
    expect(res.body.ticket).toBe('unpaid');
    expect(pool.query).not.toHaveBeenCalled();
  });

  it('accepts other event types without doing anything', async () => {
    const res = await send(eventOf('checkout.session.expired'));

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ received: true });
    expect(pool.query).not.toHaveBeenCalled();
  });

  it('refuses a message signed with the wrong secret', async () => {
    const body = eventOf('checkout.session.completed');

    const res = await send(body, sign(body, { secret: 'whsec_someone_else' }));

    expect(res.status).toBe(400);
    expect(pool.query).not.toHaveBeenCalled();
  });

  it('refuses a message whose body was changed after signing', async () => {
    const signature = sign(eventOf('checkout.session.completed'));
    const tampered = eventOf('checkout.session.completed', { ...paidSession, amount_total: 1 });

    const res = await send(tampered, signature);

    expect(res.status).toBe(400);
    expect(pool.query).not.toHaveBeenCalled();
  });

  it('refuses an old message, so it cannot be replayed', async () => {
    const body = eventOf('checkout.session.completed');
    const tenMinutesAgo = Math.floor(Date.now() / 1000) - 10 * 60;

    const res = await send(body, sign(body, { timestamp: tenMinutesAgo }));

    expect(res.status).toBe(400);
  });

  it('refuses a message without a signature', async () => {
    const res = await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .send(eventOf('checkout.session.completed'));

    expect(res.status).toBe(400);
  });

  it('asks Stripe to retry when the database fails', async () => {
    pool.query.mockRejectedValueOnce(new Error('connect ECONNREFUSED'));

    const res = await send(eventOf('checkout.session.completed'));

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Could not save the ticket' });
  });

  it('is turned off until the webhook secret is set', async () => {
    delete process.env.STRIPE_WEBHOOK_SECRET;

    const res = await send(eventOf('checkout.session.completed'));

    expect(res.status).toBe(503);
  });

  it("doesn't stop other routes from reading JSON bodies", async () => {
    const res = await request(app).post('/api/payments/confirm').send({ sessionId: 'cs_test_abc123' });

    // 401 means the body parser and auth ran normally (no login was sent).
    expect(res.status).toBe(401);
  });
});

describe('isValidSignature', () => {
  const body = Buffer.from('{"id":"evt_1"}');
  const now = 1_700_000_000_000;
  const timestamp = now / 1000;

  it('accepts a correct signature', () => {
    expect(isValidSignature(body, sign(body.toString(), { timestamp }), SECRET, now)).toBe(true);
  });

  it('accepts the header when Stripe sends more than one signature', () => {
    const header = `${sign(body.toString(), { timestamp })},v1=${'0'.repeat(64)}`;
    expect(isValidSignature(body, header, SECRET, now)).toBe(true);
  });

  it.each([undefined, '', 't=abc,v1=xyz', `t=${timestamp}`, `t=${timestamp},v1=not-hex`])(
    'rejects the header %p',
    (header) => {
      expect(isValidSignature(body, header, SECRET, now)).toBe(false);
    }
  );
});
