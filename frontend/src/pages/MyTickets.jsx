import { useCallback, useState } from 'react'
import EventCard from '../components/events/EventCard.jsx'
import Ticket from '../components/ticket/Ticket.jsx'
import Button from '../components/ui/Button.jsx'
import { EmptyState, ErrorState, LoadingList } from '../components/ui/AsyncState.jsx'
import { useAsync } from '../hooks/useAsync.js'
import { useNow } from '../hooks/useNow.js'
import { ROUTES, eventPath } from '../routes.js'
import { getMyRegistrations, splitRegistrations } from '../services/feedApi.js'
import { useSession } from '../services/session.js'
import './ForYou.css'
import './MyTickets.css'

const TABS = [
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'past', label: 'Past' },
]

function MyTickets() {
  const session = useSession()
  const now = useNow()
  const isAttendee = session?.user?.role === 'attendee'
  const [tab, setTab] = useState('upcoming')
  const [openTicket, setOpenTicket] = useState(null)
  const closeTicket = useCallback(() => setOpenTicket(null), [])

  const { status, data, error, retry } = useAsync(getMyRegistrations, isAttendee)
  const groups = status === 'success' ? splitRegistrations(data, now) : null
  const shown = groups?.[tab] ?? []

  return (
    <div className="container page-tickets">
      <header>
        <h1>My tickets</h1>
      </header>

      {!session && (
        <EmptyState
          title="Log in to see your tickets"
          action={<Button to={ROUTES.login}>Log in</Button>}
        >
          Your registrations appear here once you're logged in.
        </EmptyState>
      )}

      {session && !isAttendee && (
        <EmptyState title="Tickets are for attendees">
          Log in with an attendee account to register for events and see your tickets.
        </EmptyState>
      )}

      {isAttendee && (
        <>
          <div className="tabs" role="tablist" aria-label="Registrations">
            {TABS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                role="tab"
                id={`tab-${id}`}
                aria-selected={tab === id}
                aria-controls="registrations-panel"
                className={`tabs__tab ${tab === id ? 'is-active' : ''}`.trim()}
                onClick={() => setTab(id)}
              >
                {label}
                {groups && <span className="tabs__count">{groups[id].length}</span>}
              </button>
            ))}
          </div>

          <div id="registrations-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
            {status === 'loading' && <LoadingList label="Loading your tickets..." />}

            {status === 'error' && (
              <ErrorState
                title="We couldn't load your tickets"
                message={error?.message}
                onRetry={retry}
              />
            )}

            {status === 'success' && shown.length === 0 && (
              <EmptyState
                title={tab === 'upcoming' ? 'No upcoming events' : 'No past events'}
                action={
                  tab === 'upcoming' ? (
                    <Button to={ROUTES.search} variant="secondary">
                      Find events
                    </Button>
                  ) : null
                }
              >
                {tab === 'upcoming'
                  ? "You haven't registered for anything coming up."
                  : 'Events you attended will show up here.'}
              </EmptyState>
            )}

            {shown.length > 0 && (
              <ul className="ticket-list">
                {shown.map((registration) => (
                  <li key={registration.id}>
                    <EventCard
                      event={registration.event}
                      to={eventPath(registration.eventId)}
                      headingLevel={2}
                    />
                    {tab === 'upcoming' && (
                      <Button
                        size="sm"
                        className="ticket-list__button"
                        onClick={() => setOpenTicket(registration)}
                        aria-label={`View ticket for ${registration.event.title}`}
                      >
                        View ticket
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}

      {openTicket && (
        <Ticket
          registration={openTicket}
          attendeeEmail={session?.user?.email}
          onClose={closeTicket}
        />
      )}
    </div>
  )
}

export default MyTickets