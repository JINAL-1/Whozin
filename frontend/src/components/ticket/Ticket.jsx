import { useEffect, useRef } from 'react'
import Button from '../ui/Button.jsx'
import { getDateParts } from '../../utils/formatEvent.js'
import './Ticket.css'

// Decorative stripes drawn from the ticket code (not a scannable barcode).
function barsFor(code) {
  const bars = []
  for (const char of code) {
    const n = char.charCodeAt(0)
    bars.push((n % 3) + 1, ((n >> 2) % 2) + 1)
  }
  return bars
}

function Stripes({ code }) {
  const widths = barsFor(code)
  const starts = widths.map((_, index) =>
    widths.slice(0, index).reduce((sum, width) => sum + width, 0),
  )
  const total = widths.reduce((sum, width) => sum + width, 0)

  return (
    <svg
      className="ticket__stripes"
      viewBox={`0 0 ${total} 48`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {widths.map((width, index) =>
        index % 2 === 0 ? (
          <rect key={index} x={starts[index]} y="0" width={width} height="48" />
        ) : null,
      )}
    </svg>
  )
}

function Ticket({ registration, attendeeEmail, onClose }) {
  const { event, ticketCode } = registration
  const date = getDateParts(event.startsAt)
  const closeRef = useRef(null)

  useEffect(() => {
    const previous = document.activeElement
    closeRef.current?.focus()

    const onKeyDown = (keyEvent) => {
      if (keyEvent.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)

    return () => {
      document.removeEventListener('keydown', onKeyDown)
      previous?.focus?.()
    }
  }, [onClose])

  return (
    <div className="ticket-backdrop" onClick={onClose}>
      <div
        className="ticket"
        role="dialog"
        aria-modal="true"
        aria-label={`Ticket for ${event.title}`}
        onClick={(clickEvent) => clickEvent.stopPropagation()}
      >
        <p className="ticket__label">Admit one</p>
        <h2 className="ticket__title">{event.title}</h2>

        <dl className="ticket__details">
          <div>
            <dt>Date</dt>
            <dd>{date.full}</dd>
          </div>
          <div>
            <dt>Location</dt>
            <dd>{event.location}</dd>
          </div>
          {attendeeEmail && (
            <div>
              <dt>Attendee</dt>
              <dd>{attendeeEmail}</dd>
            </div>
          )}
        </dl>

        <div className="ticket__code">
          <Stripes code={ticketCode} />
          <p aria-label="Ticket code">{ticketCode}</p>
        </div>

        <Button ref={closeRef} onClick={onClose} fullWidth>
          Close
        </Button>
      </div>
    </div>
  )
}

export default Ticket