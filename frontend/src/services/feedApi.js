import { getRegistrationStatus } from './registrationApi.js'
import { searchEvents } from './eventApi.js'
import { normalizeEvent } from '../utils/normalizeEvent.js'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001'

export const ENDPOINTS = {
  recommended: '/api/events/recommended',
  myRegistrations: '/api/registrations/mine',
}

// If an endpoint isn't deployed yet, fall back to what the current backend can do.
const NOT_DEPLOYED = new Set([400, 404, 405])

async function authorizedGet(path) {
  const token = localStorage.getItem('token')
  if (!token) throw new Error('Please log in to see this page.')

  let response
  try {
    response = await fetch(`${API_URL}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
  } catch {
    throw new Error("We couldn't reach the server. Check your connection and try again.")
  }

  const body = await response.json().catch(() => null)
  return { response, body }
}

function failure(response, body, fallback) {
  const error = new Error(body?.error || body?.message || fallback)
  error.status = response.status
  return error
}

export async function getRecommendedEvents() {
  const { response, body } = await authorizedGet(ENDPOINTS.recommended)

  if (NOT_DEPLOYED.has(response.status)) {
    return searchEvents()
  }

  if (!response.ok) throw failure(response, body, 'Unable to load recommendations.')
  if (!Array.isArray(body?.events)) throw new Error('The server returned an invalid event list.')

  return body.events.map(normalizeEvent)
}

export function makeTicketCode(registrationId, eventId) {
  const pad = (value, size) => String(value ?? 0).padStart(size, '0')
  return `WZ-${pad(registrationId, 5)}-${pad(eventId, 4)}`
}

function normalizeRegistration(row) {
  const event = normalizeEvent(row.event ?? row)
  const eventId = row.event_id ?? event?.id
  const id = row.id ?? row.registration_id ?? eventId

  return {
    id,
    eventId,
    registeredAt: row.registered_at ?? null,
    ticketCode: row.ticket_code || makeTicketCode(id, eventId),
    event,
  }
}

export async function getMyRegistrations() {
  const { response, body } = await authorizedGet(ENDPOINTS.myRegistrations)

  if (NOT_DEPLOYED.has(response.status)) {
    const events = await searchEvents()
    const checked = await Promise.all(
      events.map(async (event) => {
        try {
          return (await getRegistrationStatus(event.id)) ? event : null
        } catch {
          return null
        }
      }),
    )
    return checked
      .filter(Boolean)
      .map((event) => normalizeRegistration({ event_id: event.id, event }))
  }

  if (!response.ok) throw failure(response, body, 'Unable to load your registrations.')
  if (!Array.isArray(body?.registrations)) {
    throw new Error('The server returned an invalid registration list.')
  }

  return body.registrations.map(normalizeRegistration)
}

// Upcoming (soonest first) and past (latest first).
export function splitRegistrations(registrations, now) {
  const time = (item) => new Date(item.event?.startsAt).getTime()
  const valid = registrations.filter((item) => !Number.isNaN(time(item)))

  return {
    upcoming: valid.filter((item) => time(item) > now).sort((a, b) => time(a) - time(b)),
    past: valid.filter((item) => time(item) <= now).sort((a, b) => time(b) - time(a)),
  }
}