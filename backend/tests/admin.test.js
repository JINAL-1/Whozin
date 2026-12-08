const request = require('supertest');
const jwt = require('jsonwebtoken');

jest.mock('../src/db', () => ({
  query: jest.fn(),
}));

const pool = require('../src/db');
const app = require('../src/app');

const SECRET = 'test-secret';

beforeAll(() => {
  process.env.JWT_SECRET = SECRET;
});

beforeEach(() => {
  pool.query.mockReset();
});

function tokenFor(role = 'admin') {
  return jwt.sign(
    { id: 1, role },
    SECRET,
    { expiresIn: '1h' }
  );
}

function activeAdmin() {
  pool.query.mockResolvedValueOnce([
    [{ role: 'admin', account_status: 'active' }],
  ]);
}

describe('Administrator authorization', () => {
  it('requires authentication', async () => {
    const res = await request(app)
      .get('/api/admin/users');

    expect(res.status).toBe(401);
    expect(pool.query).not.toHaveBeenCalled();
  });

  it.each(['attendee', 'organizer'])(
    'rejects the %s role',
    async (role) => {
      pool.query.mockResolvedValueOnce([
        [{
          id: 1,
          role,
          account_status: 'active',
        }],
      ]);
  
      const res = await request(app)
        .get('/api/admin/users')
        .set('Authorization', `Bearer ${tokenFor(role)}`);
  
      expect(res.status).toBe(403);
      expect(res.body.error).toBe('Administrator access required');
      expect(pool.query).toHaveBeenCalledTimes(1);
    }
  );

  it('rejects a suspended administrator', async () => {
    pool.query.mockResolvedValueOnce([
      [{ role: 'admin', account_status: 'suspended' }],
    ]);

    const res = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${tokenFor()}`);

    expect(res.status).toBe(403);
  });

  it('rejects revoked administrator privileges', async () => {
    pool.query.mockResolvedValueOnce([
      [{ role: 'attendee', account_status: 'active' }],
    ]);

    const res = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${tokenFor()}`);

    expect(res.status).toBe(403);
  });

  it('prevents public administrator registration', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'admin@example.com',
        password: 'testpassword123',
        role: 'admin',
      });

    expect(res.status).toBe(400);
    expect(pool.query).not.toHaveBeenCalled();
  });
});

describe('Administrator account management', () => {
  it('returns users without selecting password hashes', async () => {
    activeAdmin();

    const users = [
      {
        id: 5,
        email: 'user@example.com',
        role: 'attendee',
        account_status: 'active',
      },
    ];

    pool.query.mockResolvedValueOnce([users]);

    const res = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${tokenFor()}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ users });

    const [sql] = pool.query.mock.calls[1];

    expect(sql).not.toContain('password_hash');
    expect(sql).not.toContain('SELECT *');
  });

  it('suspends an account without deleting it', async () => {
    activeAdmin();
    pool.query.mockResolvedValueOnce([{ affectedRows: 1 }]);

    const res = await request(app)
      .patch('/api/admin/users/5/suspend')
      .set('Authorization', `Bearer ${tokenFor()}`);

    expect(res.status).toBe(200);

    const [sql, params] = pool.query.mock.calls[1];

    expect(sql).toContain("account_status = 'suspended'");
    expect(sql).toContain("role != 'admin'");
    expect(sql).not.toContain('DELETE');
    expect(params).toEqual([5]);
  });

  it('restores a suspended account', async () => {
    activeAdmin();
    pool.query.mockResolvedValueOnce([{ affectedRows: 1 }]);

    const res = await request(app)
      .patch('/api/admin/users/5/restore')
      .set('Authorization', `Bearer ${tokenFor()}`);

    expect(res.status).toBe(200);

    const [sql] = pool.query.mock.calls[1];

    expect(sql).toContain("account_status = 'active'");
  });

  it('rejects an account that cannot be suspended', async () => {
    activeAdmin();
    pool.query.mockResolvedValueOnce([{ affectedRows: 0 }]);

    const res = await request(app)
      .patch('/api/admin/users/1/suspend')
      .set('Authorization', `Bearer ${tokenFor()}`);

    expect(res.status).toBe(409);
  });
});

describe('Administrator event management', () => {
  it('archives an event without deleting registrations', async () => {
    activeAdmin();
    pool.query.mockResolvedValueOnce([{ affectedRows: 1 }]);

    const res = await request(app)
      .patch('/api/admin/events/10/archive')
      .set('Authorization', `Bearer ${tokenFor()}`);

    expect(res.status).toBe(200);

    const [sql, params] = pool.query.mock.calls[1];

    expect(sql).toContain("status = 'archived'");
    expect(sql).not.toContain('DELETE');
    expect(params).toEqual([10]);
  });

  it('restores an eligible archived event', async () => {
    activeAdmin();
    pool.query.mockResolvedValueOnce([{ affectedRows: 1 }]);

    const res = await request(app)
      .patch('/api/admin/events/10/restore')
      .set('Authorization', `Bearer ${tokenFor()}`);

    expect(res.status).toBe(200);

    const [sql] = pool.query.mock.calls[1];

    expect(sql).toContain("e.status = 'published'");
    expect(sql).toContain("e.status = 'archived'");
    expect(sql).toContain("u.account_status = 'active'");
    expect(sql).toContain('TIMESTAMP');
  });

  it('rejects an event that cannot be restored', async () => {
    activeAdmin();
    pool.query.mockResolvedValueOnce([{ affectedRows: 0 }]);

    const res = await request(app)
      .patch('/api/admin/events/10/restore')
      .set('Authorization', `Bearer ${tokenFor()}`);

    expect(res.status).toBe(409);
  });

  it('allows administrators to view event registrations', async () => {
    activeAdmin();

    const registrations = [
      {
        registration_id: 9,
        event_id: 10,
        attendee_email: 'user@example.com',
      },
    ];

    pool.query.mockResolvedValueOnce([registrations]);

    const res = await request(app)
      .get('/api/admin/events/10/registrations')
      .set('Authorization', `Bearer ${tokenFor()}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ registrations });
  });
});