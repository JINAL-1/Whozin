const request = require('supertest');
const jwt = require('jsonwebtoken');

// Replace the MySQL pool so these tests run without a database.
jest.mock('../src/db', () => ({ query: jest.fn() }));

const pool = require('../src/db');
const app = require('../src/app');

const SECRET = 'test-secret';
const attendeeToken = () =>
  jwt.sign({ id: 5, email: 'sam@lakeheadu.ca', role: 'attendee' }, SECRET, { expiresIn: '1h' });

const register = (eventId) =>
  request(app)
    .post(`/api/registrations/${eventId}`)
    .set('Authorization', `Bearer ${attendeeToken()}`);

beforeAll(() => {
  process.env.JWT_SECRET = SECRET;
});

beforeEach(() => {
  pool.query.mockReset();
});

describe('POST /api/registrations/:eventId', () => {
  it('blocks registering for an event that has already started', async () => {
    pool.query.mockResolvedValueOnce([[{ id: 5, role: 'attendee', account_status: 'active' }]]);
    pool.query.mockResolvedValueOnce([
      [{ id: 1, ticket_price: '0.00', status: 'published', has_started: 1 }],
    ]);

    const res = await register(1);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'This event has already started, so registration is closed' });
    expect(pool.query).toHaveBeenCalledTimes(2);
  });

  it('asks the database whether the event has started, using Thunder Bay time', async () => {
    pool.query.mockResolvedValueOnce([[{ id: 5, role: 'attendee', account_status: 'active' }]]);
    pool.query
      .mockResolvedValueOnce([[{ id: 1, ticket_price: '0.00', status: 'published', has_started: 0 }]])
      .mockResolvedValueOnce([{ insertId: 9 }]);

    const res = await register(1);

    expect(res.status).toBe(201);
    const [sql, params] = pool.query.mock.calls[1];
    expect(sql).toContain('TIMESTAMP(event_date, event_time) <= ?');
    expect(params[0]).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
    expect(params[1]).toBe(1);
  });

  it('still blocks cancelled events', async () => {
    pool.query.mockResolvedValueOnce([[{ id: 5, role: 'attendee', account_status: 'active' }]]);
    pool.query.mockResolvedValueOnce([
      [{ id: 1, ticket_price: '0.00', status: 'cancelled', has_started: 0 }],
    ]);

    const res = await register(1);

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Registration is closed for this event');
  });
});

describe('GET /api/registrations/:eventId', () => {
  const status = (eventId) =>
    request(app)
      .get(`/api/registrations/${eventId}`)
      .set('Authorization', `Bearer ${attendeeToken()}`);

      it('says registered when the attendee has a registration', async () => {
        pool.query.mockResolvedValueOnce([
          [{ id: 5, role: 'attendee', account_status: 'active' }],
        ]);

        pool.query.mockResolvedValueOnce([
          [{ id: 9, amount_paid: '0.00' }],
        ]);

        const res = await status(1);

        expect(res.status).toBe(200);
        expect(res.body).toEqual({ registered: true, paid: false });
        expect(pool.query).toHaveBeenCalledWith(
          expect.stringContaining('attendee_id = ?'),
          [5, 1]
        );
      });

  it('says not registered when there is no registration', async () => {
    pool.query.mockResolvedValueOnce([[{ id: 5, role: 'attendee', account_status: 'active' }]]);
    pool.query.mockResolvedValueOnce([[]]);

    const res = await status(1);

    expect(res.body).toEqual({ registered: false, paid: false });
  });

  it('says when the attendee bought a ticket', async () => {
    pool.query.mockResolvedValueOnce([
      [{ id: 5, role: 'attendee', account_status: 'active' }],
    ]);

    pool.query.mockResolvedValueOnce([
      [{ id: 9, amount_paid: '20.00' }],
    ]);

    const res = await status(1);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      registered: true,
      paid: true,
    });
  });

  it('needs a login', async () => {
    const res = await request(app).get('/api/registrations/1');

    expect(res.status).toBe(401);
    expect(pool.query).not.toHaveBeenCalled();
  });

  it('rejects an invalid event id', async () => {
    pool.query.mockResolvedValueOnce([[{ id: 5, role: 'attendee', account_status: 'active' }]]);
    const res = await status('abc');

    expect(res.status).toBe(400);
    expect(pool.query).toHaveBeenCalledTimes(1);
  });
});

describe('DELETE /api/registrations/:eventId', () => {
  const cancel = (eventId) =>
    request(app)
      .delete(`/api/registrations/${eventId}`)
      .set('Authorization', `Bearer ${attendeeToken()}`);

  it("cancels the attendee's own registration", async () => {
    pool.query.mockResolvedValueOnce([[{ id: 5, role: 'attendee', account_status: 'active' }]]);
    pool.query.mockResolvedValueOnce([{ affectedRows: 1 }]);

    const res = await cancel(1);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ message: 'Your registration was cancelled.' });
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('DELETE FROM registrations WHERE attendee_id = ? AND event_id = ?'),
      [5, 1]
    );
  });

  it('only deletes free registrations', async () => {
    pool.query.mockResolvedValueOnce([
      [{ id: 5, role: 'attendee', account_status: 'active' }],
    ]);

    pool.query.mockResolvedValueOnce([
      { affectedRows: 1 },
    ]);

    const res = await cancel(1);

    expect(res.status).toBe(200);
    expect(pool.query.mock.calls[1][0])
      .toContain('amount_paid = 0');
  });

  it('returns 404 when the attendee was not registered', async () => {
    pool.query.mockResolvedValueOnce([
      [{ id: 5, role: 'attendee', account_status: 'active' }],
    ]);

    pool.query
      .mockResolvedValueOnce([{ affectedRows: 0 }])
      .mockResolvedValueOnce([[]]);

    const res = await cancel(1);

    expect(res.status).toBe(404);
    expect(res.body.error).toBe('You are not registered for this event');
  });

  it('keeps a paid ticket and points to the refund instead', async () => {
    pool.query.mockResolvedValueOnce([
      [{ id: 5, role: 'attendee', account_status: 'active' }],
    ]);

    pool.query
      .mockResolvedValueOnce([{ affectedRows: 0 }])
      .mockResolvedValueOnce([[{ id: 9 }]]);

    const res = await cancel(1);

    expect(res.status).toBe(400);
    expect(res.body.error).toBe(
      'This is a paid ticket. Cancel it with a refund instead.'
    );
  });

  it('needs a login', async () => {
    const res = await request(app).delete('/api/registrations/1');

    expect(res.status).toBe(401);
    expect(pool.query).not.toHaveBeenCalled();
  });
});

describe('GET /api/registrations/mine', () => {
  const history = () =>
    request(app)
      .get('/api/registrations/mine')
      .set('Authorization', `Bearer ${attendeeToken()}`);

  it('returns the attendee’s registered events', async () => {
    pool.query.mockResolvedValueOnce([[{ id: 5, role: 'attendee', account_status: 'active' }]]);
    const registrations = [
      {
        registration_id: 9,
        event_id: 1,
        title: 'Community Game Night',
        registration_status: 'upcoming',
      },
      {
        registration_id: 10,
        event_id: 2,
        title: 'Previous Event',
        registration_status: 'past',
      },
    ];

    pool.query.mockResolvedValueOnce([registrations]);

    const res = await history();

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ registrations });

    const [sql, params] = pool.query.mock.calls[1];

    expect(sql).toContain('WHERE r.attendee_id = ?');
    expect(params[1]).toBe(5);
  });

  it('returns an empty list for a new attendee', async () => {
    pool.query.mockResolvedValueOnce([[{ id: 5, role: 'attendee', account_status: 'active' }]]);
    pool.query.mockResolvedValueOnce([[]]);

    const res = await history();

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ registrations: [] });
  });

  it('requires authentication', async () => {
    const res = await request(app)
      .get('/api/registrations/mine');

    expect(res.status).toBe(401);
    expect(pool.query).not.toHaveBeenCalled();
  });

  it('rejects organizer accounts', async () => {
    pool.query.mockResolvedValueOnce([[{ id: 6, role: 'organizer', account_status: 'active' }]]);
    const token = jwt.sign(
      { id: 6, role: 'organizer' },
      SECRET
    );

    const res = await request(app)
      .get('/api/registrations/mine')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(403);
    expect(pool.query).toHaveBeenCalledTimes(1);
  });
});

describe('GET /api/registrations/:eventId/ticket', () => {
  const ticket = (eventId) =>
    request(app)
      .get(`/api/registrations/${eventId}/ticket`)
      .set('Authorization', `Bearer ${attendeeToken()}`);

  const freeTicket = {
    registration_id: 9,
    event_id: 1,
    title: 'Community Game Night',
    ticket_price: '0.00',
    status: 'published',
  };

  it('returns a valid free event ticket', async () => {
    pool.query.mockResolvedValueOnce([[{ id: 5, role: 'attendee', account_status: 'active' }]]);
    pool.query.mockResolvedValueOnce([[freeTicket]]);

    const res = await ticket(1);

    expect(res.status).toBe(200);
    expect(res.body.ticket.ticket_code).toBe('WHZ-000009');
    expect(res.body.ticket.ticket_type).toBe('free');
  });

  it('only retrieves the logged-in attendee’s ticket', async () => {
    pool.query.mockResolvedValueOnce([[{ id: 5, role: 'attendee', account_status: 'active' }]]);
    pool.query.mockResolvedValueOnce([[freeTicket]]);

    await ticket(1);

    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('r.attendee_id = ?'),
      [5, 1]
    );
  });

  it('returns 404 when no registration exists', async () => {
    pool.query.mockResolvedValueOnce([[{ id: 5, role: 'attendee', account_status: 'active' }]]);
    pool.query.mockResolvedValueOnce([[]]);

    const res = await ticket(1);

    expect(res.status).toBe(404);
  });

  it('rejects tickets for cancelled events', async () => {
    pool.query.mockResolvedValueOnce([[{ id: 5, role: 'attendee', account_status: 'active' }]]);
    pool.query.mockResolvedValueOnce([
      [{ ...freeTicket, status: 'cancelled' }],
    ]);

    const res = await ticket(1);

    expect(res.status).toBe(400);
  });

  it('blocks unverified paid tickets', async () => {
    pool.query.mockResolvedValueOnce([[{ id: 5, role: 'attendee', account_status: 'active' }]]);
    pool.query.mockResolvedValueOnce([
      [{ ...freeTicket, ticket_price: '20.00' }],
    ]);

    const res = await ticket(1);

    expect(res.status).toBe(403);
  });

  it('rejects invalid event IDs', async () => {
    pool.query.mockResolvedValueOnce([[{ id: 5, role: 'attendee', account_status: 'active' }]]);
    const res = await ticket('abc');

    expect(res.status).toBe(400);
    expect(pool.query).toHaveBeenCalledTimes(1);
  });

  it('requires authentication', async () => {
    const res = await request(app)
      .get('/api/registrations/1/ticket');

    expect(res.status).toBe(401);
    expect(pool.query).not.toHaveBeenCalled();
  });
});

describe('Archived event safeguards', () => {
  it('blocks registration for an archived event', async () => {
    pool.query.mockResolvedValueOnce([[{ id: 5, role: 'attendee', account_status: 'active' }]])
      .mockResolvedValueOnce([[{ id: 1, status: 'archived', ticket_price: '0.00', has_started: 0 }]]);
    const res = await register(1);
    expect(res.status).toBe(400);
    expect(pool.query).toHaveBeenCalledTimes(2);
  });
  it('blocks ticket retrieval for an archived event', async () => {
    pool.query.mockResolvedValueOnce([[{ id: 5, role: 'attendee', account_status: 'active' }]])
      .mockResolvedValueOnce([[{ registration_id: 9, status: 'archived', ticket_price: '0.00' }]]);
    const res = await request(app).get('/api/registrations/1/ticket')
      .set('Authorization', `Bearer ${attendeeToken()}`);
    expect(res.status).toBe(409);
    expect(res.body).not.toHaveProperty('ticket');
  });
  it('preserves archived registrations in history', async () => {
    const registrations = [{ registration_id: 9, registration_status: 'archived' }];
    pool.query.mockResolvedValueOnce([[{ id: 5, role: 'attendee', account_status: 'active' }]])
      .mockResolvedValueOnce([registrations]);
    const res = await request(app).get('/api/registrations/mine')
      .set('Authorization', `Bearer ${attendeeToken()}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ registrations });
    expect(pool.query.mock.calls[1][0]).toContain("WHEN e.status = 'archived' THEN 'archived'");
  });
});
