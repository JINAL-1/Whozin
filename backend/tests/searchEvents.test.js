const request = require('supertest');
const jwt = require('jsonwebtoken');

// Replace the MySQL pool so these tests run without a database.
jest.mock('../src/db', () => ({ query: jest.fn() }));

const pool = require('../src/db');
const app = require('../src/app');
const { todayInThunderBay, nowInThunderBay } = require('../src/utils/dates');

// Only the clock is faked, so Supertest's own timers keep working.
const REAL_TIMERS = [
  'nextTick', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval',
  'setTimeout', 'clearTimeout', 'queueMicrotask',
];

afterEach(() => {
  jest.useRealTimers();
});

beforeEach(() => {
  pool.query.mockReset();
  pool.query.mockResolvedValue([[]]);
});

describe('GET /api/events', () => {
  it('only asks for events that have not started yet', async () => {
    // 10:30 p.m. on Nov 11 in Thunder Bay.
    jest.useFakeTimers({ now: new Date('2026-11-12T03:30:05Z'), doNotFake: REAL_TIMERS });

    const res = await request(app).get('/api/events');

    expect(res.status).toBe(200);
    const [sql, params] = pool.query.mock.calls[0];
    expect(sql).toContain('TIMESTAMP(event_date, event_time) > ?');
    expect(params).toEqual(['%%', '%%', '2026-11-11 22:30:05']);
  });

  it('still filters by keyword and location', async () => {
    jest.useFakeTimers({ now: new Date('2026-11-12T03:30:05Z'), doNotFake: REAL_TIMERS });

    await request(app).get('/api/events?keyword=jazz&location=Thunder%20Bay');

    const [, params] = pool.query.mock.calls[0];
    expect(params).toEqual(['%jazz%', '%Thunder Bay%', '2026-11-11 22:30:05']);
  });

  it('still only returns published events, soonest first', async () => {
    await request(app).get('/api/events');

    const [sql] = pool.query.mock.calls[0];
    expect(sql).toContain("status = 'published'");
    expect(sql).toContain('ORDER BY event_date ASC, event_time ASC');
  });

  it('returns 500 without database details when the query fails', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    pool.query.mockRejectedValue(new Error('connect ECONNREFUSED 10.0.0.5:3306'));

    const res = await request(app).get('/api/events');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Could not retrieve events' });
    console.error.mockRestore();
  });
});

describe('nowInThunderBay', () => {
  it('gives the date and time in Thunder Bay, not UTC', () => {
    expect(nowInThunderBay(new Date('2026-11-12T03:30:05Z'))).toBe('2026-11-11 22:30:05');
  });

  it('writes midnight as 00, not 24', () => {
    expect(nowInThunderBay(new Date('2026-11-12T05:00:00Z'))).toBe('2026-11-12 00:00:00');
  });

  it('follows daylight saving time in the summer', () => {
    expect(nowInThunderBay(new Date('2026-07-01T16:15:00Z'))).toBe('2026-07-01 12:15:00');
  });
});

describe('todayInThunderBay', () => {
  it('uses Thunder Bay time, not the server clock in UTC', () => {
    // 10:30 p.m. on Nov 11 in Thunder Bay is already Nov 12 in UTC.
    expect(todayInThunderBay(new Date('2026-11-12T03:30:00Z'))).toBe('2026-11-11');
    expect(todayInThunderBay(new Date('2026-11-12T05:30:00Z'))).toBe('2026-11-12');
  });

  it('follows daylight saving time in the summer', () => {
    expect(todayInThunderBay(new Date('2026-07-01T03:59:00Z'))).toBe('2026-06-30');
    expect(todayInThunderBay(new Date('2026-07-01T04:00:00Z'))).toBe('2026-07-01');
  });
});


describe('GET /api/events/recommended', () => {
  const SECRET = 'test-secret';

  beforeAll(() => {
    process.env.JWT_SECRET = SECRET;
  });

  function mockActiveUser(role = 'attendee') {
    pool.query.mockResolvedValueOnce([
      [{
        id: 5,
        email: 'sam@lakeheadu.ca',
        role,
        account_status: 'active',
      }],
    ]);
  }

  const recommended = (role = 'attendee') =>
    request(app)
      .get('/api/events/recommended')
      .set(
        'Authorization',
        `Bearer ${jwt.sign({ id: 5, role }, SECRET)}`
      );

  it('returns recommended events', async () => {
    mockActiveUser();

    const events = [
      { id: 1, title: 'Game Night', relevance_score: 3 },
      { id: 2, title: 'Winter Market', relevance_score: 0 },
    ];

    pool.query.mockResolvedValueOnce([events]);

    const res = await recommended();

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ events });
  });

  it('only requests upcoming published events', async () => {
    mockActiveUser();

    const res = await recommended();

    expect(res.status).toBe(200);

    const [sql] = pool.query.mock.calls[1];

    expect(sql).toContain("e.status = 'published'");
    expect(sql).toContain(
      'TIMESTAMP(e.event_date, e.event_time) > ?'
    );
  });

  it('excludes events the attendee already registered for', async () => {
    mockActiveUser();

    const res = await recommended();

    expect(res.status).toBe(200);

    const [sql, params] = pool.query.mock.calls[1];

    expect(sql).toContain('NOT EXISTS');
    expect(params[0]).toBe(5);
    expect(params[2]).toBe(5);
  });

  it('prioritizes relevant organizers and limits results', async () => {
    mockActiveUser();

    const res = await recommended();

    expect(res.status).toBe(200);

    const [sql] = pool.query.mock.calls[1];

    expect(sql).toContain('ORDER BY relevance_score DESC');
    expect(sql).toContain('LIMIT 12');
  });

  it('returns an empty list when no events are available', async () => {
    mockActiveUser();

    pool.query.mockResolvedValueOnce([[]]);

    const res = await recommended();

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ events: [] });
  });

  it('requires authentication', async () => {
    const res = await request(app)
      .get('/api/events/recommended');

    expect(res.status).toBe(401);
    expect(pool.query).not.toHaveBeenCalled();
  });

  it('rejects organizer accounts', async () => {
    mockActiveUser('organizer');

    const res = await recommended('organizer');

    expect(res.status).toBe(403);
    expect(res.body.error).toBe(
      'Only attendees can view recommendations'
    );
    expect(pool.query).toHaveBeenCalledTimes(1);
  });
});

describe('Archived event visibility', () => {
  it('prevents public access to archived events', async () => {
    pool.query.mockResolvedValueOnce([
      [{
        id: 10,
        title: 'Archived Event',
        status: 'archived',
        going_count: 3,
      }],
    ]);

    const res = await request(app)
      .get('/api/events/10');

    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Event not found');
  });
});
