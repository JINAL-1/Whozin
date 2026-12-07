// Talks to Stripe's REST API with fetch, so no extra package is needed.
// The secret key only lives in the server's environment (STRIPE_SECRET_KEY).
const STRIPE_API = 'https://api.stripe.com/v1';

class StripeError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'StripeError';
    this.status = status;
  }
}

function isConfigured() {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

// Stripe expects form-encoded bodies with nested keys,
// e.g. line_items[0][price_data][unit_amount]=2000.
function toForm(value, prefix, form = new URLSearchParams()) {
  if (value === undefined || value === null) return form;

  if (typeof value === 'object') {
    Object.entries(value).forEach(([key, item]) => {
      toForm(item, prefix ? `${prefix}[${key}]` : key, form);
    });
  } else {
    form.append(prefix, String(value));
  }

  return form;
}

async function stripeRequest(method, path, params) {
  let response;

  try {
    response = await fetch(`${STRIPE_API}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params ? toForm(params).toString() : undefined,
    });
  } catch {
    throw new StripeError('Could not reach Stripe', 502);
  }

  const body = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new StripeError(body.error?.message || 'Stripe request failed', response.status);
  }

  return body;
}

function createCheckoutSession(params) {
  return stripeRequest('POST', '/checkout/sessions', params);
}

function getCheckoutSession(sessionId) {
  return stripeRequest('GET', `/checkout/sessions/${encodeURIComponent(sessionId)}`);
}

module.exports = {
  StripeError,
  isConfigured,
  toForm,
  createCheckoutSession,
  getCheckoutSession,
};
