import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App.jsx'
import EventRegistration from '../components/events/EventRegistration.jsx'
import { redirectTo } from '../services/redirect.js'
import { apiEvent, logInAs } from './fakeBackend.js'

// These tests talk to a fake backend, whatever .env.local says.
vi.hoisted(() => {
  vi.stubEnv('VITE_DEMO_MODE', 'false')
})

// Leaving for Stripe's payment page is replaced, so the tests stay on the page.
vi.mock('../services/redirect.js', () => ({ redirectTo: vi.fn() }))

const STRIPE_URL = 'https://checkout.stripe.com/c/pay/cs_test_abc123'

// A small fake of the API for one paid event (id 7, $20).
let ticket
let checkoutReply
let confirmReply
let refundReply
let fetchMock

function reply(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

beforeEach(() => {
  ticket = { registered: false, paid: false }
  checkoutReply = reply(201, { url: STRIPE_URL, sessionId: 'cs_test_abc123' })
  confirmReply = () => {
    const created = !ticket.registered
    ticket = { registered: true, paid: true }
    return reply(created ? 201 : 200, { registered: true, eventId: 7, amountPaid: 20 })
  }

  refundReply = () => {
    ticket = { registered: false, paid: false }
    return reply(200, { refunded: true, amountRefunded: 20 })
  }

  fetchMock = vi.fn(async (input, options = {}) => {
    const url = new URL(String(input), 'http://localhost')
    const method = options.method ?? 'GET'

    if (url.pathname === '/api/events/7') {
      return reply(200, { event: apiEvent({ id: 7, title: 'Christmas Concert', ticket_price: '20.00', going_count: 3 }) })
    }
    if (url.pathname === '/api/registrations/7' && method === 'GET') return reply(200, ticket)
    if (url.pathname === '/api/payments/checkout/7' && method === 'POST') return checkoutReply
    if (url.pathname === '/api/payments/confirm' && method === 'POST') return confirmReply(options)
    if (url.pathname === '/api/payments/refund/7' && method === 'POST') return refundReply()

    return reply(404, { error: 'Not found' })
  })
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.mocked(redirectTo).mockClear()
  localStorage.clear()
})

// Shows the current address, to check what's left in it after Stripe.
function CurrentAddress() {
  const location = useLocation()
  return <p data-testid="address">{location.pathname + location.search}</p>
}

function renderTickets(path = '/events/7', going = 3) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <EventRegistration eventId={7} initialGoing={going} price={20} />
      <CurrentAddress />
    </MemoryRouter>,
  )
}

const buyButton = () => screen.findByRole('button', { name: 'Buy ticket – $20' })
const callsTo = (path) =>
  fetchMock.mock.calls.filter(([input]) => new URL(String(input), 'http://localhost').pathname === path)

describe('buying a ticket', () => {
  it('shows the price on a Buy ticket button for attendees', async () => {
    logInAs('attendee')
    renderTickets()

    expect(screen.getByRole('heading', { name: 'Tickets' })).toBeInTheDocument()
    expect(await buyButton()).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Register for Free' })).not.toBeInTheDocument()
  })

  it("sends the attendee to Stripe's payment page", async () => {
    const user = userEvent.setup()
    logInAs('attendee')
    renderTickets()

    await user.click(await buyButton())

    expect(callsTo('/api/payments/checkout/7')).toHaveLength(1)
    expect(redirectTo).toHaveBeenCalledWith(STRIPE_URL)
    expect(screen.getByRole('button', { name: 'Opening secure payment...' })).toBeDisabled()
  })

  it('never sends a price to the server', async () => {
    const user = userEvent.setup()
    logInAs('attendee')
    renderTickets()

    await user.click(await buyButton())

    const [, options] = callsTo('/api/payments/checkout/7')[0]
    expect(options.body).toBeUndefined()
  })

  it("explains when the payment can't be started", async () => {
    const user = userEvent.setup()
    checkoutReply = reply(503, { error: 'Ticket sales are not set up yet. Please try again later.' })
    logInAs('attendee')
    renderTickets()

    await user.click(await buyButton())

    expect(await screen.findByRole('alert')).toHaveTextContent('Ticket sales are not set up yet.')
    expect(await buyButton()).toBeEnabled()
    expect(redirectTo).not.toHaveBeenCalled()
  })

  it('asks visitors who are not logged in to log in', () => {
    renderTickets()

    expect(screen.getByRole('link', { name: 'Log in to buy a ticket' })).toHaveAttribute('href', '/login')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('tells organizers that only attendees can buy tickets', () => {
    logInAs('organizer')
    renderTickets()

    expect(screen.getByText('Only attendee accounts can buy tickets.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Buy ticket/ })).not.toBeInTheDocument()
  })
})

describe('coming back from Stripe', () => {
  it('confirms the payment, shows the ticket and adds the attendee to the count', async () => {
    logInAs('attendee')
    renderTickets('/events/7?checkout=success&session_id=cs_test_abc123', 3)

    expect(await screen.findByText('You have a ticket')).toBeInTheDocument()
    expect(screen.getByText("Payment received. You're going!")).toBeInTheDocument()
    expect(screen.getByText('4 people are going')).toBeInTheDocument()

    const [, options] = callsTo('/api/payments/confirm')[0]
    expect(JSON.parse(options.body)).toEqual({ sessionId: 'cs_test_abc123' })
  })

  it('confirms each payment only once', async () => {
    logInAs('attendee')
    renderTickets('/events/7?checkout=success&session_id=cs_test_abc123')

    await screen.findByText('You have a ticket')

    expect(callsTo('/api/payments/confirm')).toHaveLength(1)
  })

  it("doesn't count the attendee twice when Stripe's webhook saved the ticket first", async () => {
    ticket = { registered: true, paid: true }
    logInAs('attendee')
    renderTickets('/events/7?checkout=success&session_id=cs_test_abc123', 4)

    expect(await screen.findByText('You have a ticket')).toBeInTheDocument()
    expect(screen.getByText('4 people are going')).toBeInTheDocument()
  })

  it('removes the payment details from the address afterwards', async () => {
    logInAs('attendee')
    renderTickets('/events/7?checkout=success&session_id=cs_test_abc123')

    await screen.findByText('You have a ticket')

    // React Router updates the address in a separate render, so wait for it.
    await waitFor(() => expect(screen.getByTestId('address')).toHaveTextContent(/^\/events\/7$/))
  })

  it("shows the server's message when the payment didn't go through", async () => {
    confirmReply = () => reply(402, { error: "Your payment hasn't gone through, so you haven't been charged" })
    logInAs('attendee')
    renderTickets('/events/7?checkout=success&session_id=cs_test_abc123')

    expect(await screen.findByRole('alert')).toHaveTextContent("Your payment hasn't gone through")
    expect(await buyButton()).toBeInTheDocument()
  })

  it('says nothing was charged when the attendee cancels on Stripe', async () => {
    logInAs('attendee')
    renderTickets('/events/7?checkout=cancelled')

    expect(await screen.findByText("Payment cancelled. You haven't been charged.")).toBeInTheDocument()
    expect(await buyButton()).toBeInTheDocument()
    expect(callsTo('/api/payments/confirm')).toHaveLength(0)
    await waitFor(() => expect(screen.getByTestId('address')).toHaveTextContent(/^\/events\/7$/))
  })
})

describe('a ticket that was already bought', () => {
  it('is remembered when the page is opened again, with a refund option instead of Cancel', async () => {
    ticket = { registered: true, paid: true }
    logInAs('attendee')
    renderTickets()

    expect(await screen.findByText('You have a ticket')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel ticket and get refund' })).toBeInTheDocument()
    expect(screen.getByText('Refunds are available until the event starts.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancel registration' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Buy ticket/ })).not.toBeInTheDocument()
  })
})

describe('refunding a ticket', () => {
  async function openRefund(user, going = 5) {
    ticket = { registered: true, paid: true }
    logInAs('attendee')
    renderTickets('/events/7', going)
    await user.click(await screen.findByRole('button', { name: 'Cancel ticket and get refund' }))
  }

  it('asks for confirmation before refunding', async () => {
    const user = userEvent.setup()
    await openRefund(user)

    expect(
      screen.getByText("Cancel your ticket? You'll get $20 back, and you won't be on the guest list anymore."),
    ).toBeInTheDocument()
    expect(callsTo('/api/payments/refund/7')).toHaveLength(0)
  })

  it('keeps the ticket when the attendee changes their mind', async () => {
    const user = userEvent.setup()
    await openRefund(user)

    await user.click(screen.getByRole('button', { name: 'Keep my ticket' }))

    expect(screen.getByText('You have a ticket')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel ticket and get refund' })).toBeInTheDocument()
    expect(callsTo('/api/payments/refund/7')).toHaveLength(0)
  })

  it('refunds the ticket, updates the count and offers the ticket again', async () => {
    const user = userEvent.setup()
    await openRefund(user, 5)

    await user.click(screen.getByRole('button', { name: 'Yes, refund $20' }))

    expect(
      await screen.findByText(
        'Your ticket was cancelled and $20 was refunded. It can take 5 to 10 business days to show up on your card.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByText('4 people are going')).toBeInTheDocument()
    expect(await buyButton()).toBeInTheDocument()
    expect(callsTo('/api/payments/refund/7')).toHaveLength(1)
  })

  it('keeps the ticket and explains when the refund fails', async () => {
    const user = userEvent.setup()
    refundReply = () => reply(400, { error: 'Refunds close when the event starts' })
    await openRefund(user)

    await user.click(screen.getByRole('button', { name: 'Yes, refund $20' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Refunds close when the event starts')
    expect(screen.getByText('You have a ticket')).toBeInTheDocument()
  })
})

describe('event page', () => {
  it('shows the Buy ticket section on a paid event', async () => {
    logInAs('attendee')
    render(
      <MemoryRouter initialEntries={['/events/7']}>
        <App />
      </MemoryRouter>,
    )

    expect(await screen.findByRole('heading', { name: 'Christmas Concert' })).toBeInTheDocument()
    expect(await buyButton()).toBeInTheDocument()
    expect(screen.getByText('3 people are going')).toBeInTheDocument()
  })
})
