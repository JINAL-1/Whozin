import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import ShareButton from '../components/events/ShareButton.jsx'
import ShareLinks from '../components/events/ShareLinks.jsx'
import Add2Cal from '../components/events/Add2Cal.jsx'
import Button from '../components/ui/Button.jsx'
import { ROUTES, eventPath } from '../routes.js'
import { useNow } from '../hooks/useNow.js'
import { getEventById } from '../services/getEvent.js'
import { hasStarted } from '../utils/eventTiming.js'
import { sampleEvents } from '../data/sampleEvents.js'
import EventRegistration from '../components/events/EventRegistration.jsx'
import { formatPrice, getDateParts } from '../utils/formatEvent.js'
import './EventDetails.css'
import './StatusPage.css'

function EventDetails() {
  const { id } = useParams()
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState({ key: null, event: null, error: '' })
  const now = useNow()

  // A new key on each load (or retry), so the page knows when it is still loading.
  const requestKey = `${id}:${attempt}`

  useEffect(() => {
    let active = true

    getEventById(id)
      .then((event) => {
        if (active) setResult({ key: requestKey, event, error: '' })
      })
      .catch((requestError) => {
        if (active) {
          setResult({
            key: requestKey,
            event: null,
            error: requestError.message || 'Unable to load this event.',
          })
        }
      })

    return () => {
      active = false
    }
  }, [id, requestKey])

  if (result.key !== requestKey) {
    return (
      <section className="status-page container" aria-busy="true">
        <p role="status">Loading event...</p>
      </section>
    )
  }

  if (result.error) {
    return (
      <section className="status-page container" aria-labelledby="status-title">
        <h1 id="status-title">We could not load this event</h1>
        <p role="alert">{result.error}</p>
        <div className="status-page__actions">
          <Button onClick={() => setAttempt((count) => count + 1)}>Try again</Button>
          <Button to={ROUTES.search} variant="secondary">
            See all events
          </Button>
        </div>
      </section>
    )
  }

  if (!result.event) {
    return (
      <section className="status-page container" aria-labelledby="status-title">
        <h1 id="status-title">Event not found</h1>
        <p>The link may be mistyped, or the event may have been cancelled or removed.</p>
        <div className="status-page__actions">
          <Button to={ROUTES.search}>Find events</Button>
          <Button to={ROUTES.home} variant="secondary">
            Go to the homepage
          </Button>
        </div>
      </section>
    )
  }

  const { event } = result
  const hasDate = !Number.isNaN(new Date(event.startsAt).getTime())
  const date = hasDate ? getDateParts(event.startsAt) : null
  const priceLabel = formatPrice(event.price)
  const shareUrl = new URL(eventPath(event.id), window.location.origin).href

  // A cancelled or past event keeps its page, so old links still explain
  // what happened, but people can't register, save or share it.
  const isCancelled = event.status === 'cancelled'
  const hasEnded = hasStarted(event, now)
  const isActive = !isCancelled && !hasEnded

  // US-06: Check event eligibility. Free events get free registration and
  // paid events get a Buy ticket button; an unknown price gets neither.
  const hasKnownPrice =
    event.price !== null &&
    event.price !== undefined &&
    event.price !== '' &&
    Number.isFinite(Number(event.price)) &&
    Number(event.price) >= 0

  const isBackendEvent =
    !String(event.id).startsWith('demo-') &&
    !sampleEvents.some(
      (sample) => String(sample.id) === String(event.id)
    )

  const canRegister =
    isActive &&
    isBackendEvent &&
    hasKnownPrice &&
    event.status === 'published'

  return (
    <article className="event-details container" aria-labelledby="event-title">
      <Link to={ROUTES.search} className="event-details__back">
        See all events
      </Link>

      <header className="event-details__header">
        {date && (
          <time className="event-details__date" dateTime={event.startsAt}>
            <span className="event-details__month">{date.month}</span>
            <span className="event-details__day">{date.day}</span>
            <span className="event-details__weekday">{date.weekday}</span>
          </time>
        )}
        <div>
          {event.category && <p className="event-details__category">{event.category}</p>}
          <h1 id="event-title">{event.title}</h1>
        </div>
      </header>

      {!isActive && (
        <section
          className={`event-details__notice ${isCancelled ? '' : 'event-details__notice--ended'}`.trim()}
          aria-labelledby="notice-title"
        >
          <h2 id="notice-title">
            {isCancelled ? 'This event has been cancelled' : 'This event has already started'}
          </h2>
          <p>
            {isCancelled
              ? "The organizer cancelled it, so it's no longer taking place."
              : 'Registration and sharing are closed. Have a look at what else is coming up in Thunder Bay.'}
          </p>
          <Button to={ROUTES.search} variant="secondary" size="sm">
            Find other events
          </Button>
        </section>
      )}

      <dl className="event-details__facts">
        <div>
          <dt>When</dt>
          <dd>{date ? date.full : 'Date to be announced'}</dd>
        </div>
        <div>
          <dt>Where</dt>
          <dd>{event.location}</dd>
        </div>
        {priceLabel && (
          <div>
            <dt>Price</dt>
            <dd>{priceLabel}</dd>
          </div>
        )}
      </dl>

      {event.description && (
        <p className="event-details__description">{event.description}</p>
      )}

      {/* US-06: Free Event Registration, and paid tickets through Stripe */}
      {canRegister && (
        <EventRegistration
          key={event.id}
          eventId={event.id}
          initialGoing={event.going_count ?? 0}
          price={Number(event.price)}
        />
      )}

      {isActive && (
        <section className="event-details__calendar" aria-labelledby="calendar-title">
          <h2 id="calendar-title">Save this event</h2>
          <Add2Cal event={event} />
        </section>
      )}

      {isActive && (
        <section className="event-details__share" aria-labelledby="share-title">
          <h2 id="share-title">Share this event</h2>
          <ShareButton url={shareUrl} />
          <ShareLinks title={event.title} url={shareUrl} />
        </section>
      )}
    </article>
  )
}

export default EventDetails
