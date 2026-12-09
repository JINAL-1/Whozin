const request = require('supertest');
const jwt = require('jsonwebtoken');

// Replace the MySQL pool so these tests run without a database.
jest.mock('../src/db', () => ({ query: jest.fn() }));

const pool = require('../src/db');
const app = require('../src/app');

const SECRET = 'test-secret';
const organizerToken = () =>
  jwt.sign({ id: 3, email: 'org@lakeheadu.ca', role: 'organizer' }, SECRET, { expiresIn: '1h' });

const validEvent = {
  title: 'Christmas Concert',
  description: 'Choir and holiday music.',
  event_date: '2099-12-15',
  event_time: '18:30',
  location: 'Hilldale Lutheran Church, Thunder Bay',
  image_url: null,
  capacity: null,
};

const create = (fields) =>
  request(app)
    .post('/api/events')
    .set('Authorization', `Bearer ${organizerToken()}`)
    .send({ ...validEvent, ...fields });

const edit = (fields) =>
  request(app)
    .put('/api/events/7')
    .set('Authorization', `Bearer ${organizerToken()}`)
    .send({ ...validEvent, ...fields });

beforeAll(() => {
  process.env.JWT_SECRET = SECRET;
});

// The login check may look the organizer up in the database, so answer that
// lookup separately and only count the queries that touch events.
const organizer = { id: 3, email: 'org@lakeheadu.ca', role: 'organizer', account_status: 'active' };
const isUserLookup = (sql) => /FROM\s+users/i.test(sql);
const eventQueries = () => pool.query.mock.calls.filter(([sql]) => !isUserLookup(sql));

beforeEach(() => {
  pool.query.mockReset();
  pool.query.mockImplementation(async (sql) => (isUserLookup(sql) ? [[organizer]] : [{ insertId: 7 }]));
});

describe('ticket price when creating an event', () => {
  it.each([0, 20, 12.5, '19.99', 0.5, 10000])('saves the price %p', async (price) => {
    const res = await create({ ticket_price: price });

    expect(res.status).toBe(201);
    const params = eventQueries()[0][1];
    expect(Number(params[7])).toBe(Number(price));
  });

  it.each([
    [0.25, 'Paid tickets must cost at least $0.50'],
    [1.999, 'Ticket price can have at most 2 decimal places'],
    [-1, 'Ticket price must be between $0 and $10,000'],
    [10001, 'Ticket price must be between $0 and $10,000'],
    ['abc', 'Ticket price must be between $0 and $10,000'],
  ])('refuses the price %p', async (price, error) => {
    const res = await create({ ticket_price: price });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe(error);
    expect(eventQueries()).toHaveLength(0);
  });
});

describe('ticket price when editing an event', () => {
  it('refuses a price under the $0.50 minimum', async () => {
    const res = await edit({ ticket_price: 0.1 });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Paid tickets must cost at least $0.50');
    expect(eventQueries()).toHaveLength(0);
  });
});
