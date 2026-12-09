// Shared route paths. Import these instead of typing paths by hand
// so links keep working if a path changes.
export const ROUTES = {
  home: '/',
  search: '/search',
  createEvent: '/events/new',
  myEvents: '/events/mine',
  event: '/events/:id',
  forYou: '/for-you',
  tickets: '/tickets',
  login: '/login',
  signup: '/signup',
  admin: '/admin',
}

// Link to one event's page, e.g. eventPath(42) -> '/events/42'
export function eventPath(id) {
  return `/events/${encodeURIComponent(id)}`
}

// Who sees each link: 'guest' (logged out), 'attendee', 'organizer' or 'admin'.
// Only organizers can create and manage events, so attendees don't see
// links to pages that would turn them away.
export const MAIN_NAV = [
  { to: ROUTES.search, label: 'Find events', for: ['guest', 'attendee', 'organizer', 'admin'] },
  { to: ROUTES.createEvent, label: 'Create event', for: ['guest', 'organizer'] },
  { to: ROUTES.myEvents, label: 'My events', for: ['organizer'] },
  { to: ROUTES.forYou, label: 'For you', for: ['attendee'] },
  { to: ROUTES.tickets, label: 'My tickets', for: ['attendee'] },
  { to: ROUTES.admin, label: 'Admin dashboard', for: ['admin'] },
]

export function navLinksFor(session) {
  const role = session?.user?.role
  const audience = ['attendee', 'organizer', 'admin'].includes(role) ? role : 'guest'
  return MAIN_NAV.filter((item) => item.for.includes(audience))
}
