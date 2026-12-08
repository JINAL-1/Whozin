import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ROUTES } from '../../routes.js'
import { confirmPayment, refundTicket, startCheckout } from '../../services/paymentApi.js'
import { redirectTo } from '../../services/redirect.js'
import {
  cancelRegistration,
  getRegistration,
  registerForEvent,
} from '../../services/registrationApi.js'
import { useSession } from '../../services/session.js'
import { formatPrice } from '../../utils/formatEvent.js'
import Button from '../ui/Button.jsx'
import './EventRegistration.css'

function goingLabel(count, isPaid) {
  if (count === 0) return isPaid ? 'Be the first to get a ticket' : 'Be the first to register'
  return count === 1 ? '1 person is going' : `${count} people are going`
}

// US-06: free registration, and paid tickets through Stripe Checkout.
// Remembers the attendee's registration after a refresh, lets them cancel a
// free one, and shows how many people are going.
function EventRegistration({ eventId, initialGoing = 0, price = 0 }) {
  const session = useSession()
  const isAttendee = session?.user?.role === 'attendee'
  const isPaid = Number(price) > 0
  const priceLabel = formatPrice(price)

  // Stripe sends the attendee back with ?checkout=success&session_id=... or ?checkout=cancelled.
  const [searchParams, setSearchParams] = useSearchParams()
  const checkoutResult = searchParams.get('checkout')
  const checkoutSessionId = checkoutResult === 'success' ? searchParams.get('session_id') : null

  const [going, setGoing] = useState(initialGoing)
  // Which event and login the saved status belongs to, so a different
  // event or account starts out as "checking".
  const statusKey = `${eventId}:${isAttendee ? session.token : ''}`
  const [status, setStatus] = useState({ key: null, registered: false, paid: false })
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  // A refund is money, so the attendee confirms it on the page first.
  const [confirmingRefund, setConfirmingRefund] = useState(false)
  // One confirmation per payment, even if React runs the effect twice.
  const confirmation = useRef({ sessionId: null, promise: null })

  useEffect(() => {
    if (!isAttendee) return undefined
    let active = true

    async function loadStatus() {
      if (checkoutSessionId) {
        if (confirmation.current.sessionId !== checkoutSessionId) {
          confirmation.current = { sessionId: checkoutSessionId, promise: confirmPayment(checkoutSessionId) }
        }

        try {
          const { created } = await confirmation.current.promise
          if (!active) return
          setStatus({ key: statusKey, registered: true, paid: true })
          if (created) setGoing((count) => count + 1)
          setMessage("Payment received. You're going!")
          setSearchParams({}, { replace: true })
          return
        } catch (confirmError) {
          if (!active) return
          setError(confirmError.message || "We couldn't check your payment.")
          setSearchParams({}, { replace: true })
          // Fall through: show whatever the server has saved for this attendee.
        }
      }

      let registration = { registered: false, paid: false }

      try {
        registration = await getRegistration(eventId)
      } catch {
        // If the check fails, show the Register or Buy button. Trying again is
        // safe: the server says if they're already registered.
      }

      if (!active) return
      setStatus({ key: statusKey, ...registration })

      // Came back from Stripe without paying.
      if (checkoutResult === 'cancelled') {
        setMessage("Payment cancelled. You haven't been charged.")
        setSearchParams({}, { replace: true })
      }
    }

    loadStatus()

    return () => {
      active = false
    }
  }, [eventId, isAttendee, statusKey, checkoutResult, checkoutSessionId, setSearchParams])

  const checking = isAttendee && status.key !== statusKey
  const registered = isAttendee && !checking && status.registered
  const hasPaidTicket = registered && status.paid

  const handleRegister = async () => {
    setBusy(true)
    setError('')
    setMessage('')

    try {
      await registerForEvent(eventId)
      setStatus({ key: statusKey, registered: true, paid: false })
      setGoing((count) => count + 1)
      setMessage("You're registered. See you there!")
    } catch (requestError) {
      if (requestError.status === 409) {
        // Already registered, e.g. from another tab.
        setStatus({ key: statusKey, registered: true, paid: false })
      } else {
        setError(requestError.message || 'Registration failed. Please try again.')
      }
    } finally {
      setBusy(false)
    }
  }

  const handleBuy = async () => {
    setBusy(true)
    setError('')
    setMessage('')

    try {
      const url = await startCheckout(eventId)
      // Leave busy on: the browser is about to open Stripe's payment page.
      redirectTo(url)
    } catch (requestError) {
      if (requestError.status === 409) {
        setStatus({ key: statusKey, registered: true, paid: true })
      } else {
        setError(requestError.message || "We couldn't start the payment. Please try again.")
      }
      setBusy(false)
    }
  }

  const handleRefund = async () => {
    setBusy(true)
    setError('')
    setMessage('')

    try {
      const amountRefunded = await refundTicket(eventId)
      setStatus({ key: statusKey, registered: false, paid: false })
      setGoing((count) => Math.max(0, count - 1))
      setConfirmingRefund(false)
      setMessage(
        `Your ticket was cancelled and ${formatPrice(amountRefunded ?? price)} was refunded. ` +
          'It can take 5 to 10 business days to show up on your card.',
      )
    } catch (requestError) {
      if (requestError.status === 404) {
        setStatus({ key: statusKey, registered: false, paid: false })
        setConfirmingRefund(false)
      } else {
        setError(requestError.message || "We couldn't refund your ticket. Please try again.")
      }
    } finally {
      setBusy(false)
    }
  }

  const handleCancel = async () => {
    setBusy(true)
    setError('')
    setMessage('')

    try {
      await cancelRegistration(eventId)
      setStatus({ key: statusKey, registered: false, paid: false })
      setGoing((count) => Math.max(0, count - 1))
      setMessage('Your registration was cancelled.')
    } catch (requestError) {
      if (requestError.status === 404) {
        setStatus({ key: statusKey, registered: false, paid: false })
      } else {
        setError(requestError.message || 'Could not cancel. Please try again.')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="event-registration" aria-labelledby="registration-title">
      <h2 id="registration-title">{isPaid ? 'Tickets' : 'Register'}</h2>
      <p className="event-registration__going">{goingLabel(going, isPaid)}</p>

      {!session && (
        <p className="event-registration__note">
          <Button to={ROUTES.login} size="sm">
            {isPaid ? 'Log in to buy a ticket' : 'Log in to register'}
          </Button>
        </p>
      )}

      {session && !isAttendee && (
        <p className="event-registration__note">
          {isPaid
            ? 'Only attendee accounts can buy tickets.'
            : 'Only attendee accounts can register for events.'}
        </p>
      )}

      {checking && (
        <p role="status">{checkoutSessionId ? 'Confirming your payment...' : 'Checking your registration...'}</p>
      )}

      {isAttendee && !checking && !registered && !isPaid && (
        <Button onClick={handleRegister} disabled={busy}>
          {busy ? 'Registering...' : 'Register for Free'}
        </Button>
      )}

      {isAttendee && !checking && !registered && isPaid && (
        <>
          <Button onClick={handleBuy} disabled={busy}>
            {busy ? 'Opening secure payment...' : `Buy ticket – ${priceLabel}`}
          </Button>
          <p className="event-registration__note">
            You'll pay on Stripe's secure checkout page. Whozin never sees your card details.
          </p>
        </>
      )}

      {registered && !hasPaidTicket && (
        <div className="event-registration__registered">
          <p className="event-registration__badge">You're going</p>
          <Button variant="secondary" size="sm" onClick={handleCancel} disabled={busy}>
            {busy ? 'Cancelling...' : 'Cancel registration'}
          </Button>
        </div>
      )}

      {hasPaidTicket && (
        <>
          <div className="event-registration__registered">
            <p className="event-registration__badge">You have a ticket</p>
            {!confirmingRefund && (
              <Button variant="secondary" size="sm" onClick={() => setConfirmingRefund(true)} disabled={busy}>
                Cancel ticket and get refund
              </Button>
            )}
          </div>

          {confirmingRefund ? (
            <div className="event-registration__confirm" role="group" aria-label="Confirm refund">
              <p>
                Cancel your ticket? You'll get {priceLabel} back, and you won't be on the guest list anymore.
              </p>
              <div className="event-registration__registered">
                <Button size="sm" onClick={handleRefund} disabled={busy}>
                  {busy ? 'Refunding...' : `Yes, refund ${priceLabel}`}
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setConfirmingRefund(false)} disabled={busy}>
                  Keep my ticket
                </Button>
              </div>
            </div>
          ) : (
            <p className="event-registration__note">Refunds are available until the event starts.</p>
          )}
        </>
      )}

      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}

export default EventRegistration
