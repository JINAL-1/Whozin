
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001'

// Shared request helper for all administrator API calls.
async function adminRequest(path, options = {}) {
  const token = localStorage.getItem('token')

  if (!token) {
    throw new Error('Please log in to access the admin dashboard.')
  }

  let response

  try {
    response = await fetch(`${API_URL}/api/admin${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...options.headers,
      },
    })
  } catch {
    throw new Error('Unable to connect to the server. Please try again.')
  }

  let result

  try {
    result = await response.json()
  } catch {
    throw new Error('The server returned an invalid response.')
  }

  if (!response.ok) {
    throw new Error(
      result.error || result.message || 'Unable to complete admin request.'
    )
  }

  return result
}

// USER MANAGEMENT

export async function getAdminUsers() {
  const result = await adminRequest('/users')

  if (!Array.isArray(result.users)) {
    throw new Error('The server returned an invalid user list.')
  }

  return result.users
}

export async function suspendUser(userId) {
  return adminRequest(`/users/${encodeURIComponent(userId)}/suspend`, {
    method: 'PATCH',
  })
}

export async function restoreUser(userId) {
  return adminRequest(`/users/${encodeURIComponent(userId)}/restore`, {
    method: 'PATCH',
  })
}

// EVENT MANAGEMENT

export async function getAdminEvents() {
  const result = await adminRequest('/events')

  if (!Array.isArray(result.events)) {
    throw new Error('The server returned an invalid event list.')
  }

  return result.events
}

export async function archiveEvent(eventId) {
  return adminRequest(`/events/${encodeURIComponent(eventId)}/archive`, {
    method: 'PATCH',
  })
}

export async function restoreEvent(eventId) {
  return adminRequest(`/events/${encodeURIComponent(eventId)}/restore`, {
    method: 'PATCH',
  })
}

// EVENT REGISTRATIONS

export async function getEventRegistrations(eventId) {
  const result = await adminRequest(
    `/events/${encodeURIComponent(eventId)}/registrations`
  )

  if (!Array.isArray(result.registrations)) {
    throw new Error('The server returned an invalid registration list.')
  }

  return result.registrations
}
