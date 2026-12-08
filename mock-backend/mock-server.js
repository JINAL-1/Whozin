
const http = require('node:http')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

const PORT = 3002
const DATA_FILE = path.join(__dirname, 'mock-data.json')

function dateOffset(days) {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return date.toISOString().slice(0, 10)
}

const events = [
  {
    id: 1001,
    title: 'Thunder Bay Winter Social',
    description: 'A community get-together with music and refreshments.',
    event_date: dateOffset(-14),
    event_time: '18:00:00',
    location: 'Lakehead University, Agora',
    category: 'Community',
    ticket_price: 0,
    image_url: null,
    capacity: 100,
  },
  {
    id: 1002,
    title: 'Downtown Winter Market',
    description: 'Explore local vendors, food, and handmade products.',
    event_date: dateOffset(2),
    event_time: '17:30:00',
    location: 'Marina Park, Thunder Bay',
    category: 'Market',
    ticket_price: 0,
    image_url: null,
    capacity: 150,
  },
  {
    id: 1003,
    title: 'Campus Open Mic Night',
    description: 'An evening of music, poetry, and performances.',
    event_date: dateOffset(5),
    event_time: '19:00:00',
    location: 'Lakehead University, The Study',
    category: 'Music',
    ticket_price: 0,
    image_url: null,
    capacity: 80,
  },
  {
    id: 1004,
    title: 'New Year Networking Meetup',
    description: 'Meet students and local professionals.',
    event_date: dateOffset(10),
    event_time: '18:30:00',
    location: 'Thunder Bay Community Auditorium',
    category: 'Networking',
    ticket_price: 0,
    image_url: null,
    capacity: 120,
  },
  {
    id: 1005,
    title: 'Winter Fun Run',
    description: 'A relaxed outdoor community fitness event.',
    event_date: dateOffset(20),
    event_time: '10:00:00',
    location: 'Prince Arthur’s Landing',
    category: 'Sports',
    ticket_price: 5,
    image_url: null,
    capacity: 200,
  },
]

function loadData() {
  try {
    const saved = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'))
    return {
      users: saved.users || [],
      registrations: saved.registrations || [],
      nextRegistrationId: saved.nextRegistrationId || 1,
    }
  } catch {
    return { users: [], registrations: [], nextRegistrationId: 1 }
  }
}

const data = loadData()
const tokens = new Map()

function saveData() {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2))
}

function send(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': 'http://localhost:5173',
    'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  })
  res.end(JSON.stringify(body))
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = ''
    req.on('data', chunk => {
      raw += chunk
      if (raw.length > 1000000) {
        reject(new Error('Request body too large'))
        req.destroy()
      }
    })
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {})
      } catch {
        reject(new Error('Invalid JSON'))
      }
    })
    req.on('error', reject)
  })
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex')
  return { salt, hash }
}

function passwordMatches(password, user) {
  const attempted = crypto.scryptSync(password, user.salt, 64)
  const saved = Buffer.from(user.passwordHash, 'hex')
  return saved.length === attempted.length &&
    crypto.timingSafeEqual(saved, attempted)
}

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    name: user.name,
  }
}

function createToken(user) {
  const token = crypto.randomBytes(32).toString('hex')
  tokens.set(token, user.id)
  return token
}

function authenticatedUser(req) {
  const header = req.headers.authorization || ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : ''
  const userId = tokens.get(token)
  return data.users.find(user => user.id === userId) || null
}

function eventById(id) {
  return events.find(event => String(event.id) === String(id))
}

function registrationFor(userId, eventId) {
  return data.registrations.find(registration =>
    registration.user_id === userId &&
    String(registration.event_id) === String(eventId)
  )
}

function makeRegistration(user, event) {
  const id = data.nextRegistrationId++
  const registration = {
    id,
    user_id: user.id,
    event_id: event.id,
    ticket_code: `WZ-${String(id).padStart(5, '0')}-${String(event.id).padStart(4, '0')}`,
    registered_at: new Date().toISOString(),
  }
  data.registrations.push(registration)
  saveData()
  return registration
}

function registrationWithEvent(registration) {
  return {
    id: registration.id,
    event_id: registration.event_id,
    ticket_code: registration.ticket_code,
    registered_at: registration.registered_at,
    event: eventById(registration.event_id),
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`)
  const pathname = url.pathname

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': 'http://localhost:5173',
      'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    })
    return res.end()
  }

  try {
    if (req.method === 'GET' && pathname === '/api/health') {
      return send(res, 200, { status: 'ok', mode: 'local-mock' })
    }

    if (req.method === 'POST' && pathname === '/api/auth/register') {
      const body = await readBody(req)
      const email = String(body.email || '').trim().toLowerCase()
      const password = String(body.password || '')
      const role = body.role === 'organizer' ? 'organizer' : 'attendee'

      if (!email || !password) {
        return send(res, 400, { error: 'Email and password are required.' })
      }
      if (password.length < 8) {
        return send(res, 400, { error: 'Password must be at least 8 characters.' })
      }
      if (data.users.some(user => user.email === email)) {
        return send(res, 409, { error: 'An account with this email already exists.' })
      }

      const credentials = hashPassword(password)
      const user = {
        id: crypto.randomUUID(),
        email,
        name: email.split('@')[0],
        role,
        salt: credentials.salt,
        passwordHash: credentials.hash,
      }
      data.users.push(user)

      // Demo-only past registration for testing the Past tickets tab.
      if (role === 'attendee') {
        makeRegistration(user, events[0])
      } else {
        saveData()
      }

      return send(res, 201, {
        token: createToken(user),
        user: publicUser(user),
      })
    }

    if (req.method === 'POST' && pathname === '/api/auth/login') {
      const body = await readBody(req)
      const email = String(body.email || '').trim().toLowerCase()
      const user = data.users.find(item => item.email === email)

      if (!user || !passwordMatches(String(body.password || ''), user)) {
        return send(res, 401, { error: 'Incorrect email or password.' })
      }

      return send(res, 200, {
        token: createToken(user),
        user: publicUser(user),
      })
    }

    if (req.method === 'GET' && pathname === '/api/events') {
      return send(res, 200, { events })
    }

    if (req.method === 'GET' && pathname === '/api/events/recommended') {
      const user = authenticatedUser(req)
      if (!user) return send(res, 401, { error: 'Please log in.' })

      const upcoming = events.filter(event => event.event_date >= dateOffset(0))
      return send(res, 200, { events: upcoming })
    }

    // This route must be before the eventId route below.
    if (req.method === 'GET' && pathname === '/api/registrations/mine') {
      const user = authenticatedUser(req)
      if (!user) return send(res, 401, { error: 'Please log in.' })
      if (user.role !== 'attendee') {
        return send(res, 403, { error: 'Tickets are for attendee accounts.' })
      }

      const registrations = data.registrations
        .filter(item => item.user_id === user.id)
        .map(registrationWithEvent)
        .filter(item => item.event)

      return send(res, 200, { registrations })
    }

    const match = pathname.match(/^\/api\/registrations\/([^/]+)$/)
    if (match) {
      const user = authenticatedUser(req)
      if (!user) return send(res, 401, { error: 'Please log in.' })
      if (user.role !== 'attendee') {
        return send(res, 403, { error: 'Only attendees can register.' })
      }

      const event = eventById(decodeURIComponent(match[1]))
      if (!event) return send(res, 404, { error: 'Event not found.' })

      const existing = registrationFor(user.id, event.id)

      if (req.method === 'GET') {
        return send(res, 200, { registered: Boolean(existing) })
      }

      if (req.method === 'POST') {
        if (existing) {
          return send(res, 409, { error: 'You are already registered.' })
        }
        const registration = makeRegistration(user, event)
        return send(res, 201, {
          message: 'Registration successful.',
          registration: registrationWithEvent(registration),
        })
      }

      if (req.method === 'DELETE') {
        if (!existing) {
          return send(res, 404, { error: 'Registration not found.' })
        }
        data.registrations = data.registrations.filter(
          item => item.id !== existing.id
        )
        saveData()
        return send(res, 200, { message: 'Registration cancelled.' })
      }
    }

    return send(res, 404, { error: 'Mock API route not found.' })
  } catch (error) {
    console.error('Mock server error:', error)
    return send(res, 500, { error: error.message || 'Internal mock server error.' })
  }
})

server.listen(PORT, () => {
  console.log(`Whozin mock backend running at http://localhost:${PORT}`)
  console.log('Demo data is stored in mock-data.json')
})
