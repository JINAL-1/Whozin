const request = require('supertest');
const jwt = require('jsonwebtoken');

// Replace the MySQL pool so these tests run without a database.
jest.mock('../src/db', () => ({ query: jest.fn() }));

const pool = require('../src/db');
const app = require('../src/app');
const { toForm } = require('../src/services/stripe');

const SECRET = 'test-secret';
const tokenFor = (role, id = 5) =>
  jwt.sign({ id, email: 'sam@lakeheadu.ca', role }, SECRET, { expiresIn: '1h' });



function mockActiveUser(role = 'attendee') {
  pool.query.mockResolvedValueOnce([[
    {
      id: 5,
      email: 'sam@lakeheadu.ca',
      role,
      account_status: 'active',
    },
  ]]);
}

const paidEvent = {
  id: 7,
  title: 'Christmas Concert',
  ticket_price: '20.00',
  status: 'published',
  capacity: null,
  has_started: 0,
  going_count: 3,
  already_registered: 0,
};

const paidSession = {
  id: 'cs_test_abc123',
  payment_status: 'paid',
  amount_total: 2000,
  metadata: { event_id: '7', attendee_id: '5' },
};

// A fake Stripe API: each call to fetch answers with the next reply.
function stripeReplies(...replies) {
  const fetch = jest.fn();
  replies.forEach(({ status = 200, body }) => {
    fetch.mockResolvedValueOnce({
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
    });
  });
  global.fetch = fetch;
  return fetch;
}

const checkout = (eventId, role = 'attendee') =>
  request(app)
    .post(`/api/payments/checkout/${eventId}`)
    .set('Authorization', `Bearer ${tokenFor(role)}`);

const confirm = (sessionId, role = 'attendee') =>
  request(app)
    .post('/api/payments/confirm')
    .set('Authorization', `Bearer ${tokenFor(role)}`)
    .send({ sessionId });

const realFetch = global.fetch;

beforeAll(() => {
  process.env.JWT_SECRET = SECRET;
});

beforeEach(() => {
  pool.query.mockReset();
  process.env.STRIPE_SECRET_KEY = 'sk_test_fake';
  process.env.FRONTEND_URL = 'https://whozin.example';
  global.fetch = jest.fn();
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  global.fetch = realFetch;
  console.error.mockRestore();
});

describe('POST /api/payments/checkout/:eventId', () => {
  it('starts a Stripe Checkout with the price from the database', async () => {
    mockActiveUser('attendee');
    pool.query.mockResolvedValueOnce([[paidEvent]]);
    const fetch = stripeReplies({
      body: { id: 'cs_test_abc123', url: 'https://checkout.stripe.com/c/pay/cs_test_abc123' },
    });

    const res = await checkout(7);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      url: 'https://checkout.stripe.com/c/pay/cs_test_abc123',
      sessionId: 'cs_test_abc123',
    });

    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe('https://api.stripe.com/v1/checkout/sessions');
    expect(options.method).toBe('POST');
    expect(options.headers.Authorization).toBe('Bearer sk_test_fake');

    const form = new URLSearchParams(options.body);
    expect(form.get('mode')).toBe('payment');
    expect(form.get('line_items[0][price_data][unit_amount]')).toBe('2000');
    expect(form.get('line_items[0][price_data][currency]')).toBe('cad');
    expect(form.get('line_items[0][quantity]')).toBe('1');
    expect(form.get('metadata[event_id]')).toBe('7');
    expect(form.get('metadata[attendee_id]')).toBe('5');
    expect(form.get('success_url')).toBe(
      'https://whozin.example/events/7?checkout=success&session_id={CHECKOUT_SESSION_ID}'
    );
    expect(form.get('cancel_url')).toBe('https://whozin.example/events/7?checkout=cancelled');
  });

  it('ignores any price the browser sends', async () => {
    mockActiveUser('attendee');
    pool.query.mockResolvedValueOnce([[paidEvent]]);
    const fetch = stripeReplies({ body: { id: 'cs_test_abc123', url: 'https://checkout.stripe.com/x' } });

    await checkout(7).send({ ticket_price: 0.01, unit_amount: 1 });

    const form = new URLSearchParams(fetch.mock.calls[0][1].body);
    expect(form.get('line_items[0][price_data][unit_amount]')).toBe('2000');
  });

  it('checks the event, the start time and existing tickets in one query', async () => {
    mockActiveUser('attendee');
    pool.query.mockResolvedValueOnce([[paidEvent]]);
    stripeReplies({ body: { id: 'cs_test_abc123', url: 'https://checkout.stripe.com/x' } });

    await checkout(7);

    const [sql, params] = pool.query.mock.calls[1];
    expect(sql).toContain('TIMESTAMP(event_date, event_time) <= ?');
    expect(params[0]).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
    expect(params.slice(1)).toEqual([5, 7]);
  });

  it.each([
    ['a free event', { ticket_price: '0.00' }, 400, 'This event is free, so you can register without paying'],
    ['a cancelled event', { status: 'cancelled' }, 400, 'Ticket sales are closed for this event'],
    ['an event that has started', { has_started: 1 }, 400, 'This event has already started, so ticket sales are closed'],
    ['a sold-out event', { capacity: 3, going_count: 3 }, 400, 'This event is sold out'],
    ['an event the attendee already has a ticket for', { already_registered: 1 }, 409, 'You already have a ticket for this event'],
    ['a price under 50 cents', { ticket_price: '0.25' }, 400, 'Online payment needs a ticket price of at least $0.50'],
  ])('refuses %s without contacting Stripe', async (_name, changes, status, error) => {
    mockActiveUser('attendee');
    pool.query.mockResolvedValueOnce([[{ ...paidEvent, ...changes }]]);

    const res = await checkout(7);

    expect(res.status).toBe(status);
    expect(res.body.error).toBe(error);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('returns 404 when the event does not exist', async () => {
    mockActiveUser('attendee');
    pool.query.mockResolvedValueOnce([[]]);

    const res = await checkout(999);

    expect(res.status).toBe(404);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('rejects an invalid event id', async () => {
    mockActiveUser('attendee');
    const res = await checkout('abc');

    expect(res.status).toBe(400);
    expect(pool.query).toHaveBeenCalledTimes(1);
  });

  it('needs a login', async () => {
    const res = await request(app).post('/api/payments/checkout/7');

    expect(res.status).toBe(401);
  });

  it('only lets attendees buy tickets', async () => {
    mockActiveUser('organizer');
    const res = await checkout(7, 'organizer');

    expect(res.status).toBe(403);
    expect(pool.query).toHaveBeenCalledTimes(1);
  });

  it('says ticket sales are not set up when there is no Stripe key', async () => {
    mockActiveUser('attendee');
    delete process.env.STRIPE_SECRET_KEY;

    const res = await checkout(7);

    expect(res.status).toBe(503);
    expect(pool.query).toHaveBeenCalledTimes(1);
  });

  it("doesn't pass Stripe's error message on to the browser", async () => {
    mockActiveUser('attendee');
    pool.query.mockResolvedValueOnce([[paidEvent]]);
    stripeReplies({ status: 401, body: { error: { message: 'Invalid API Key provided: sk_test_****' } } });

    const res = await checkout(7);

    expect(res.status).toBe(502);
    expect(res.body).toEqual({ error: "We couldn't start the payment. Please try again." });
  });

  it('handles Stripe being unreachable', async () => {
    mockActiveUser('attendee');
    pool.query.mockResolvedValueOnce([[paidEvent]]);
    global.fetch = jest.fn().mockRejectedValue(new TypeError('fetch failed'));

    const res = await checkout(7);

    expect(res.status).toBe(502);
  });
});

describe('POST /api/payments/confirm', () => {
  it('saves the ticket once Stripe says it is paid', async () => {
    mockActiveUser('attendee');
    const fetch = stripeReplies({ body: paidSession });
    pool.query.mockResolvedValueOnce([[]]); // not refunded
    pool.query.mockResolvedValueOnce([{ insertId: 12 }]);

    const res = await confirm('cs_test_abc123');

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ registered: true, eventId: 7, amountPaid: 20 });
    expect(fetch.mock.calls[0][0]).toBe('https://api.stripe.com/v1/checkout/sessions/cs_test_abc123');
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO registrations (attendee_id, event_id, amount_paid, stripe_session_id)'),
      [5, 7, 20, 'cs_test_abc123']
    );
  });

  it('is safe to confirm the same payment twice', async () => {
    mockActiveUser('attendee');
    stripeReplies({ body: paidSession });
    pool.query.mockResolvedValueOnce([[]]); // not refunded
    pool.query.mockRejectedValueOnce(Object.assign(new Error('Duplicate entry'), { code: 'ER_DUP_ENTRY' }));

    const res = await confirm('cs_test_abc123');

    expect(res.status).toBe(200);
    expect(res.body.registered).toBe(true);
  });

  it("won't bring back a ticket that was refunded", async () => {
    mockActiveUser('attendee');
    stripeReplies({ body: paidSession });
    pool.query.mockResolvedValueOnce([[{ stripe_session_id: 'cs_test_abc123' }]]);

    const res = await confirm('cs_test_abc123');

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('This ticket was refunded, so it is no longer valid');
    expect(pool.query).toHaveBeenCalledTimes(2);
  });

  it("doesn't save a ticket when the payment hasn't gone through", async () => {
    mockActiveUser('attendee');
    stripeReplies({ body: { ...paidSession, payment_status: 'unpaid' } });

    const res = await confirm('cs_test_abc123');

    expect(res.status).toBe(402);
    expect(pool.query).toHaveBeenCalledTimes(1);
  });

  it("refuses someone else's payment", async () => {
    mockActiveUser('attendee');
    stripeReplies({ body: { ...paidSession, metadata: { event_id: '7', attendee_id: '99' } } });

    const res = await confirm('cs_test_abc123');

    expect(res.status).toBe(403);
    expect(pool.query).toHaveBeenCalledTimes(1);
  });

  it('returns 404 when Stripe has no such payment', async () => {
    mockActiveUser('attendee');
    stripeReplies({ status: 404, body: { error: { message: 'No such checkout.session' } } });

    const res = await confirm('cs_test_missing');

    expect(res.status).toBe(404);
  });

  it.each([undefined, '', 'abc', 'cs_test_../../v1/charges', 123])(
    'rejects the payment reference %p without asking Stripe',
    async (sessionId) => {
      mockActiveUser('attendee');
      const res = await confirm(sessionId);

      expect(res.status).toBe(400);
      expect(global.fetch).not.toHaveBeenCalled();
    }
  );

  it('needs a login', async () => {
    const res = await request(app).post('/api/payments/confirm').send({ sessionId: 'cs_test_abc123' });

    expect(res.status).toBe(401);
  });
});

describe('POST /api/payments/refund/:eventId', () => {
  const paidTicket = {
    id: 12,
    amount_paid: '20.00',
    stripe_session_id: 'cs_test_abc123',
    status: 'published',
    has_started: 0,
  };

  const refund = (eventId, role = 'attendee') =>
    request(app)
      .post(`/api/payments/refund/${eventId}`)
      .set('Authorization', `Bearer ${tokenFor(role)}`);

  it('refunds the payment through Stripe, records it and removes the ticket', async () => {
    mockActiveUser('attendee');
    pool.query
      .mockResolvedValueOnce([[paidTicket]])
      .mockResolvedValueOnce([{ affectedRows: 1 }])
      .mockResolvedValueOnce([{ affectedRows: 1 }]);
    const fetch = stripeReplies(
      { body: { ...paidSession, payment_intent: 'pi_test_123' } },
      { body: { id: 're_test_1', amount: 2000, status: 'succeeded' } }
    );

    const res = await refund(7);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ refunded: true, amountRefunded: 20 });

    expect(fetch.mock.calls[0][0]).toBe('https://api.stripe.com/v1/checkout/sessions/cs_test_abc123');
    const [refundUrl, refundOptions] = fetch.mock.calls[1];
    expect(refundUrl).toBe('https://api.stripe.com/v1/refunds');
    expect(new URLSearchParams(refundOptions.body).get('payment_intent')).toBe('pi_test_123');
    expect(refundOptions.headers['Idempotency-Key']).toBe('refund-cs_test_abc123');

    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT IGNORE INTO refunded_payments'),
      ['cs_test_abc123', 5, 7, 20]
    );
    expect(pool.query).toHaveBeenCalledWith('DELETE FROM registrations WHERE id = ?', [12]);
  });

  it("only looks at the logged-in attendee's own ticket", async () => {
    mockActiveUser('attendee');
    pool.query.mockResolvedValueOnce([[]]);

    await refund(7);

    const [sql, params] = pool.query.mock.calls[1];
    expect(sql).toContain('r.attendee_id = ? AND r.event_id = ?');
    expect(params.slice(1)).toEqual([5, 7]);
  });

  it('keeps the ticket when Stripe refuses the refund', async () => {
    mockActiveUser('attendee');
    pool.query.mockResolvedValueOnce([[paidTicket]]);
    stripeReplies(
      { body: { ...paidSession, payment_intent: 'pi_test_123' } },
      { status: 400, body: { error: { message: 'Refund failed', code: 'insufficient_funds' } } }
    );

    const res = await refund(7);

    expect(res.status).toBe(502);
    expect(res.body).toEqual({ error: "We couldn't refund your ticket. Please try again." });
    expect(pool.query).toHaveBeenCalledTimes(2);
  });

  it('removes the ticket when the payment was already refunded in Stripe', async () => {
    mockActiveUser('attendee');
    pool.query
      .mockResolvedValueOnce([[paidTicket]])
      .mockResolvedValueOnce([{ affectedRows: 1 }])
      .mockResolvedValueOnce([{ affectedRows: 1 }]);
    stripeReplies(
      { body: { ...paidSession, payment_intent: 'pi_test_123' } },
      { status: 400, body: { error: { message: 'Already refunded', code: 'charge_already_refunded' } } }
    );

    const res = await refund(7);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ refunded: true, amountRefunded: 20 });
    expect(pool.query).toHaveBeenCalledWith('DELETE FROM registrations WHERE id = ?', [12]);
  });

  it('refuses a refund once the event has started', async () => {
    mockActiveUser('attendee');
    pool.query.mockResolvedValueOnce([[{ ...paidTicket, has_started: 1 }]]);

    const res = await refund(7);

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Refunds close when the event starts');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('still refunds a cancelled event after its start time', async () => {
    mockActiveUser('attendee');
    pool.query
      .mockResolvedValueOnce([[{ ...paidTicket, status: 'cancelled', has_started: 1 }]])
      .mockResolvedValueOnce([{ affectedRows: 1 }])
      .mockResolvedValueOnce([{ affectedRows: 1 }]);
    stripeReplies(
      { body: { ...paidSession, payment_intent: 'pi_test_123' } },
      { body: { id: 're_test_1', amount: 2000 } }
    );

    const res = await refund(7);

    expect(res.status).toBe(200);
  });

  it('sends free registrations to the normal cancel', async () => {
    mockActiveUser('attendee');
    pool.query.mockResolvedValueOnce([[{ ...paidTicket, amount_paid: '0.00', stripe_session_id: null }]]);

    const res = await refund(7);

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('This registration is free, so there is nothing to refund');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('returns 404 when the attendee has no ticket', async () => {
    mockActiveUser('attendee');
    pool.query.mockResolvedValueOnce([[]]);

    const res = await refund(7);

    expect(res.status).toBe(404);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('only lets attendees ask for refunds', async () => {
    mockActiveUser('organizer');
    const res = await refund(7, 'organizer');

    expect(res.status).toBe(403);
    expect(pool.query).toHaveBeenCalledTimes(1);
  });

  it('needs a login', async () => {
    const res = await request(app).post('/api/payments/refund/7');

    expect(res.status).toBe(401);
  });

  it('rejects an invalid event id', async () => {
    mockActiveUser('attendee');
    const res = await refund('abc');

    expect(res.status).toBe(400);
    expect(pool.query).toHaveBeenCalledTimes(1);
  });
});

describe('toForm', () => {
  it("encodes nested values the way Stripe's API expects", () => {
    const form = toForm({ a: 1, b: { c: 'x', d: [{ e: 2 }] }, skip: undefined });

    expect(form.toString()).toBe('a=1&b%5Bc%5D=x&b%5Bd%5D%5B0%5D%5Be%5D=2');
  });
});
