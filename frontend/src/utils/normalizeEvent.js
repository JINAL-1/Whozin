// Turns an event row from the API (event_date, event_time, ticket_price)
// into the shape EventCard expects (startsAt, price, category).
export function normalizeEvent(row) {
  if (!row) return null
  if (row.startsAt) return { category: 'Community', ...row }

  const date = String(row.event_date ?? '').slice(0, 10)
  const time = String(row.event_time ?? '00:00:00').slice(0, 8)

  return {
    ...row,
    startsAt: date ? `${date}T${time}` : '',
    category: row.category || 'Community',
    price: row.ticket_price === undefined ? row.price : Number(row.ticket_price),
  }
}