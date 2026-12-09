import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// These tests talk to a fake backend, whatever .env.local says.
vi.hoisted(() => {
  vi.stubEnv('VITE_DEMO_MODE', 'false')
})

import { createEvent, updateEvent } from '../services/eventApi.js'

const form = {
  title: 'Christmas Concert',
  description: 'Choir and holiday music',
  date: '2099-12-15',
  time: '18:30',
  location: 'Hilldale Church, Thunder Bay',
  image: '',
}

let fetchMock

beforeEach(() => {
  localStorage.setItem('token', 'organizer-token')
  fetchMock = vi.fn(async () => ({ ok: true, status: 201, json: async () => ({ eventId: 7 }) }))
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

const sentPrice = () => JSON.parse(fetchMock.mock.calls[0][1].body).ticket_price

describe('ticket price sent to the server', () => {
  it('sends the price of a paid event when creating it', async () => {
    await createEvent({ ...form, ticketType: 'paid', ticketPrice: '20' })

    expect(sentPrice()).toBe(20)
  })

  it('sends 0 for a free event, even if a price was typed before switching to free', async () => {
    await createEvent({ ...form, ticketType: 'free', ticketPrice: '20' })

    expect(sentPrice()).toBe(0)
  })

  it('keeps the price of a paid event when editing it', async () => {
    await updateEvent(7, { ...form, ticketType: 'paid', ticketPrice: '12.50' })

    expect(sentPrice()).toBe(12.5)
  })
})
