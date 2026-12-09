
import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import {
  getAdminUsers,
  suspendUser,
  restoreUser,
  getAdminEvents,
  archiveEvent,
  restoreEvent,
  getEventRegistrations,
} from '../services/adminApi'
import './AdminDashboard.css'

function AdminDashboard() {
  const [searchParams, setSearchParams] = useSearchParams()
  const activeTab = searchParams.get('tab') || 'overview'

  const [users, setUsers] = useState([])
  const [events, setEvents] = useState([])
  const [registrations, setRegistrations] = useState([])

  const [selectedEvent, setSelectedEvent] = useState(null)
  const [loading, setLoading] = useState(true)
  const [actionLoading, setActionLoading] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const loadDashboard = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const [userData, eventData] = await Promise.all([
        getAdminUsers(),
        getAdminEvents(),
      ])

      setUsers(userData)
      setEvents(eventData)
    } catch (err) {
      setError(err.message || 'Unable to load dashboard data.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    Promise.all([getAdminUsers(), getAdminEvents()])
      .then(([userData, eventData]) => {
        if (!cancelled) {
          setUsers(userData)
          setEvents(eventData)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err.message || 'Unable to load dashboard data.')
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [])

  const changeTab = (tab) => {
    setNotice('')
    setError('')
    setSearchParams(tab === 'overview' ? {} : { tab })
    setSelectedEvent(null)
  }

  const handleUserAction = async (user) => {
    const isSuspended = user.account_status === 'suspended'

    const confirmed = window.confirm(
      `${isSuspended ? 'Restore' : 'Suspend'} ${user.email}?`
    )

    if (!confirmed) return

    setActionLoading(`user-${user.id}`)
    setError('')
    setNotice('')

    try {
      if (isSuspended) {
        await restoreUser(user.id)
      } else {
        await suspendUser(user.id)
      }

      setNotice(
        isSuspended
          ? 'User account restored successfully.'
          : 'User account suspended successfully.'
      )

      await loadDashboard()
    } catch (err) {
      setError(err.message)
    } finally {
      setActionLoading(null)
    }
  }

  const handleEventAction = async (event) => {
    const isArchived = event.status === 'archived'

    const confirmed = window.confirm(
      `${isArchived ? 'Restore' : 'Archive'} this event?`
    )

    if (!confirmed) return

    setActionLoading(`event-${event.id}`)
    setError('')
    setNotice('')

    try {
      if (isArchived) {
        await restoreEvent(event.id)
      } else {
        await archiveEvent(event.id)
      }

      setNotice(
        isArchived
          ? 'Event restored successfully.'
          : 'Event archived successfully.'
      )

      await loadDashboard()
    } catch (err) {
      setError(err.message)
    } finally {
      setActionLoading(null)
    }
  }

  const handleViewRegistrations = async (event) => {
    setSelectedEvent(event)
    setRegistrations([])
    setError('')
    setNotice('')
    setActionLoading(`registrations-${event.id}`)

    try {
      const data = await getEventRegistrations(event.id)
      setRegistrations(data)
      setSearchParams({ tab: 'registrations' })
    } catch (err) {
      setError(err.message)
    } finally {
      setActionLoading(null)
    }
  }

  const activeUsers = users.filter(
    (user) => user.account_status === 'active'
  ).length

  const suspendedUsers = users.filter(
    (user) => user.account_status === 'suspended'
  ).length

  const publishedEvents = events.filter(
    (event) => event.status === 'published'
  ).length

  const archivedEvents = events.filter(
    (event) => event.status === 'archived'
  ).length

  const totalRegistrations = events.reduce(
    (total, event) => total + Number(event.registration_count || 0),
    0
  )

  const formatDate = (date) => {
    if (!date) return '—'

    return new Date(date).toLocaleDateString()
  }

  const renderOverview = () => (
    <>
      <div className="admin-page-heading">
        <div>
          <p className="admin-eyebrow">WHOZIN ADMINISTRATION</p>
          <h1>Dashboard Overview</h1>
          <p>Monitor users, events and platform activity.</p>
        </div>

        <button className="admin-refresh-button" onClick={loadDashboard}>
          ↻ Refresh
        </button>
      </div>

      <div className="admin-stats-grid">
        <div className="admin-stat-card">
          <span>Total Users</span>
          <strong>{users.length}</strong>
          <small>{activeUsers} active accounts</small>
        </div>

        <div className="admin-stat-card">
          <span>Suspended Users</span>
          <strong>{suspendedUsers}</strong>
          <small>Accounts currently suspended</small>
        </div>

        <div className="admin-stat-card">
          <span>Published Events</span>
          <strong>{publishedEvents}</strong>
          <small>{archivedEvents} archived events</small>
        </div>

        <div className="admin-stat-card">
          <span>Total Registrations</span>
          <strong>{totalRegistrations}</strong>
          <small>Across all events</small>
        </div>
      </div>

      <div className="admin-section-card">
        <div className="admin-section-heading">
          <div>
            <h2>Quick Management</h2>
            <p>Choose an area to manage.</p>
          </div>
        </div>

        <div className="admin-quick-actions">
          <button onClick={() => changeTab('users')}>
            <span>♙</span>
            <strong>Manage Users</strong>
            <small>View, suspend and restore accounts</small>
          </button>

          <button onClick={() => changeTab('events')}>
            <span>▣</span>
            <strong>Manage Events</strong>
            <small>View, archive and restore events</small>
          </button>

          <button onClick={() => changeTab('registrations')}>
            <span>☷</span>
            <strong>Registrations</strong>
            <small>Review event attendees</small>
          </button>
        </div>
      </div>
    </>
  )

  const renderUsers = () => (
    <>
      <div className="admin-page-heading">
        <div>
          <p className="admin-eyebrow">ACCOUNT MANAGEMENT</p>
          <h1>Users</h1>
          <p>View and manage Whozin user accounts.</p>
        </div>

        <button className="admin-refresh-button" onClick={loadDashboard}>
          ↻ Refresh
        </button>
      </div>

      <div className="admin-section-card">
        <div className="admin-table-top">
          <h2>All Users</h2>
          <span>{users.length} users</span>
        </div>

        <div className="admin-table-wrapper">
          <table className="admin-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Role</th>
                <th>Account Status</th>
                <th>Joined</th>
                <th>Action</th>
              </tr>
            </thead>

            <tbody>
              {users.map((user) => (
                <tr key={user.id}>
                  <td>
                    <strong>{user.email}</strong>
                    <small className="admin-cell-subtitle">
                      ID: {user.id}
                    </small>
                  </td>

                  <td>{user.role}</td>

                  <td>
                    <span className={`admin-status ${user.account_status}`}>
                      {user.account_status}
                    </span>
                  </td>

                  <td>{formatDate(user.created_at)}</td>

                  <td>
                    {user.role === 'admin' ? (
                      <span className="admin-protected-label">
                        Protected
                      </span>
                    ) : (
                      <button
                        className={
                          user.account_status === 'suspended'
                            ? 'admin-action-button restore'
                            : 'admin-action-button suspend'
                        }
                        disabled={actionLoading === `user-${user.id}`}
                        onClick={() => handleUserAction(user)}
                      >
                        {actionLoading === `user-${user.id}`
                          ? 'Please wait...'
                          : user.account_status === 'suspended'
                            ? 'Restore'
                            : 'Suspend'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}

              {users.length === 0 && (
                <tr>
                  <td colSpan="5" className="admin-empty">
                    No users found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )

  const renderEvents = () => (
    <>
      <div className="admin-page-heading">
        <div>
          <p className="admin-eyebrow">EVENT MANAGEMENT</p>
          <h1>Events</h1>
          <p>Review events and manage their publishing status.</p>
        </div>

        <button className="admin-refresh-button" onClick={loadDashboard}>
          ↻ Refresh
        </button>
      </div>

      <div className="admin-section-card">
        <div className="admin-table-top">
          <h2>All Events</h2>
          <span>{events.length} events</span>
        </div>

        <div className="admin-table-wrapper">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Event</th>
                <th>Organizer</th>
                <th>Event Date</th>
                <th>Registrations</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>

            <tbody>
              {events.map((event) => (
                <tr key={event.id}>
                  <td>
                    <strong>{event.title}</strong>
                    <small className="admin-cell-subtitle">
                      ID: {event.id}
                    </small>
                  </td>

                  <td>{event.organizer_email || '—'}</td>

                  <td>{formatDate(event.event_date)}</td>

                  <td>{event.registration_count ?? 0}</td>

                  <td>
                    <span className={`admin-status ${event.status}`}>
                      {event.status}
                    </span>
                  </td>

                  <td>
                    <div className="admin-event-actions">
                      <button
                        className="admin-action-button view"
                        disabled={
                          actionLoading === `registrations-${event.id}`
                        }
                        onClick={() => handleViewRegistrations(event)}
                      >
                        View registrations
                      </button>

                      {event.status === 'published' ||
                      event.status === 'archived' ? (
                        <button
                          className={
                            event.status === 'archived'
                              ? 'admin-action-button restore'
                              : 'admin-action-button suspend'
                          }
                          disabled={actionLoading === `event-${event.id}`}
                          onClick={() => handleEventAction(event)}
                        >
                          {event.status === 'archived'
                            ? 'Restore'
                            : 'Archive'}
                        </button>
                      ) : (
                        <span className="admin-protected-label">
                          No action
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}

              {events.length === 0 && (
                <tr>
                  <td colSpan="6" className="admin-empty">
                    No events found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )

  const renderRegistrations = () => (
    <>
      <div className="admin-page-heading">
        <div>
          <p className="admin-eyebrow">ATTENDEE MANAGEMENT</p>
          <h1>Registrations</h1>
          <p>View attendees registered for each event.</p>
        </div>
      </div>

      <div className="admin-section-card">
        <h2>Select an Event</h2>

        <div className="admin-event-selector">
          <select
            value={selectedEvent?.id || ''}
            onChange={(e) => {
              const event = events.find(
                (item) => String(item.id) === e.target.value
              )

              if (event) handleViewRegistrations(event)
              else {
                setSelectedEvent(null)
                setRegistrations([])
              }
            }}
          >
            <option value="">Choose an event</option>
            {events.map((event) => (
              <option key={event.id} value={event.id}>
                {event.title}
              </option>
            ))}
          </select>
        </div>

        {selectedEvent && (
          <>
            <div className="admin-table-top">
              <h2>{selectedEvent.title}</h2>
              <span>{registrations.length} registrations</span>
            </div>

            <div className="admin-table-wrapper">
              <table className="admin-table">
                <thead>
                  <tr>
                  <th>Attendee</th>
                  <th>Registration ID</th>
                  <th>Registered On</th>
                  <th>Amount Paid (CAD)</th>
                  </tr>
                </thead>

                <tbody>
                  {registrations.map((registration) => (
                    <tr key={registration.registration_id}>
                    <td>{registration.attendee_email}</td>
                    <td>{registration.registration_id}</td>
                    <td>{formatDate(registration.registered_at)}</td>
                    <td>
                      {registration.amount_paid == null
                        ? 'Unavailable'
                        : Number(registration.amount_paid) > 0
                          ? `$${Number(registration.amount_paid).toFixed(2)}`
                          : 'Free'}
                    </td>
                    </tr>
                  ))}

                  {registrations.length === 0 && (
                    <tr>
                        <td colSpan="4" className="admin-empty">
                        No registrations found for this event.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </>
  )

  return (
    <div className="admin-dashboard">
      {error && (
        <div className="admin-alert error" role="alert">
          {error}
          <button onClick={() => setError('')}>×</button>
        </div>
      )}

      {notice && (
        <div className="admin-alert success" role="status">
          {notice}
          <button onClick={() => setNotice('')}>×</button>
        </div>
      )}

      {loading ? (
        <div className="admin-loading">Loading dashboard...</div>
      ) : (
        <>
          {activeTab === 'overview' && renderOverview()}
          {activeTab === 'users' && renderUsers()}
          {activeTab === 'events' && renderEvents()}
          {activeTab === 'registrations' && renderRegistrations()}

          {!['overview', 'users', 'events', 'registrations'].includes(
            activeTab
          ) && renderOverview()}
        </>
      )}
    </div>
  )
}

export default AdminDashboard
