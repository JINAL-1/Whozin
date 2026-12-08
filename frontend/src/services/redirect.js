// Sends the browser to another website, e.g. Stripe's payment page.
// Kept in its own module so tests can replace it.
export function redirectTo(url) {
  window.location.assign(url)
}
