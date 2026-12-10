import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import AdminDashboard from '../pages/AdminDashboard.jsx'
import {
  archiveEvent,
  getAdminEvents,
  getAdminUsers,
  getEventRegistrations,
  restoreEvent,
  restoreUser,
  suspendUser,
} from '../services/adminApi.js'

vi.mock('../services/adminApi.js', () => ({
  getAdminUsers: vi.fn(),
  suspendUser: vi.fn(),
  restoreUser: vi.fn(),
  getAdminEvents: vi.fn(),
  archiveEvent: vi.fn(),
  restoreEvent: vi.fn(),
  getEventRegistrations: vi.fn(),
}))

const users = [
  {
    id: 1,
    email: 'admin@whozin.ca',
    role: 'admin',
    account_status: 'active',
    created_at: '2026-12-01T12:00:00Z',
  },
  {
    id: 2,
    email: 'attendee@whozin.ca',
    role: 'attendee',
    account_status: 'active',
    created_at: '2026-12-02T12:00:00Z',
  },
  {
    id: 3,
    email: 'host@whozin.ca',
    role: 'organizer',
    account_status: 'suspended',
    created_at: '2026-12-03T12:00:00Z',
  },
]

const events = [
  {
    id: 10,
    title: 'Holiday Market',
    organizer_email: 'host@whozin.ca',
    event_date: '2026-12-20',
    status: 'published',
    registration_count: 2,
  },
  {
    id: 11,
    title: 'Archived Event',
    organizer_email: 'host@whozin.ca',
    event_date: '2026-12-22',
    status: 'archived',
    registration_count: 1,
  },
]

function renderDashboard(path = '/admin') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AdminDashboard />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()

  vi.spyOn(window, 'confirm').mockReturnValue(true)

  getAdminUsers.mockResolvedValue(users)
  getAdminEvents.mockResolvedValue(events)
  getEventRegistrations.mockResolvedValue([])

  suspendUser.mockResolvedValue({ message: 'ok' })
  restoreUser.mockResolvedValue({ message: 'ok' })
  archiveEvent.mockResolvedValue({ message: 'ok' })
  restoreEvent.mockResolvedValue({ message: 'ok' })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('AdminDashboard', () => {
  it('loads the dashboard data from the admin APIs', async () => {
    renderDashboard()

    expect(
      await screen.findByRole('heading', { name: 'Dashboard Overview' }),
    ).toBeInTheDocument()

    expect(getAdminUsers).toHaveBeenCalledTimes(1)
    expect(getAdminEvents).toHaveBeenCalledTimes(1)
  })

  it('suspends an active non-admin account', async () => {
    const user = userEvent.setup()

    renderDashboard('/admin?tab=users')

    const email = await screen.findByText('attendee@whozin.ca')
    const row = email.closest('tr')

    await user.click(within(row).getByRole('button', { name: 'Suspend' }))

    expect(window.confirm).toHaveBeenCalledWith(
      'Suspend attendee@whozin.ca?',
    )
    expect(suspendUser).toHaveBeenCalledWith(2)

    await waitFor(() => {
      expect(getAdminUsers).toHaveBeenCalledTimes(2)
    })
  })

  it('does not allow an admin account to be suspended', async () => {
    renderDashboard('/admin?tab=users')

    const email = await screen.findByText('admin@whozin.ca')
    const row = email.closest('tr')

    expect(within(row).getByText('Protected')).toBeInTheDocument()
    expect(
      within(row).queryByRole('button', { name: 'Suspend' }),
    ).not.toBeInTheDocument()
  })

  it('archives a published event', async () => {
    const user = userEvent.setup()

    renderDashboard('/admin?tab=events')

    const title = await screen.findByText('Holiday Market')
    const row = title.closest('tr')

    await user.click(within(row).getByRole('button', { name: 'Archive' }))

    expect(window.confirm).toHaveBeenCalledWith('Archive this event?')
    expect(archiveEvent).toHaveBeenCalledWith(10)

    await waitFor(() => {
      expect(getAdminEvents).toHaveBeenCalledTimes(2)
    })
  })

  it('loads registrations for a selected event', async () => {
    const user = userEvent.setup()

    getEventRegistrations.mockResolvedValue([
      {
        registration_id: 50,
        attendee_email: 'guest@whozin.ca',
        registered_at: '2026-12-05T12:00:00Z',
      },
    ])

    renderDashboard('/admin?tab=events')

    const title = await screen.findByText('Holiday Market')
    const row = title.closest('tr')

    await user.click(
      within(row).getByRole('button', { name: 'View registrations' }),
    )

    expect(getEventRegistrations).toHaveBeenCalledWith(10)
    expect(await screen.findByText('guest@whozin.ca')).toBeInTheDocument()
  })

  it('shows an error if the dashboard API fails', async () => {
    getAdminUsers.mockRejectedValueOnce(
      new Error('Unable to load users.'),
    )

    renderDashboard()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Unable to load users.',
    )
  })
})