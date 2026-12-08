const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001'

async function paymentRequest(path, body, fallbackError) {
  const token = localStorage.getItem('token')

  if (!token) {
    throw new Error('Please log in to buy a ticket.')
  }

  let response

  try {
    response = await fetch(`${API_URL}/api/payments${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new Error("We couldn't reach the server. Check your connection and try again.")
  }

  const result = await response.json().catch(() => ({}))

  if (!response.ok) {
    const error = new Error(result.error || fallbackError)
    error.status = response.status
    throw error
  }

  return { status: response.status, ...result }
}

// Starts a Stripe Checkout for one ticket. Resolves to Stripe's payment page URL.
export async function startCheckout(eventId) {
  const result = await paymentRequest(
    `/checkout/${encodeURIComponent(eventId)}`,
    null,
    "We couldn't start the payment. Please try again.",
  )

  if (!result.url) throw new Error("We couldn't start the payment. Please try again.")
  return result.url
}

// Asks the server to check a finished Stripe Checkout and save the ticket.
// `created` is false when the ticket was already saved (e.g. by Stripe's webhook).
export async function confirmPayment(sessionId) {
  const result = await paymentRequest('/confirm', { sessionId }, "We couldn't check your payment.")
  return { created: result.status === 201, amountPaid: result.amountPaid }
}

// Cancels the attendee's paid ticket and refunds it through Stripe.
// Resolves to the amount refunded, in dollars.
export async function refundTicket(eventId) {
  const result = await paymentRequest(
    `/refund/${encodeURIComponent(eventId)}`,
    null,
    "We couldn't refund your ticket. Please try again.",
  )
  return result.amountRefunded
}
