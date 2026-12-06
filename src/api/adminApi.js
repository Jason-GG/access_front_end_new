import { httpClient } from '../services/request.js'

/**
 * List users (admin only)
 * @param {{ limit?: number, cursor?: string, search?: string, role?: 'user' | 'admin' }} params
 */
export async function listAdminUsersApi({ limit = 100, cursor, search, role } = {}) {
  const query = new URLSearchParams()
  if (limit) query.set('limit', String(limit))
  if (cursor) query.set('cursor', String(cursor))
  if (search && search.trim()) query.set('search', search.trim())
  if (role === 'admin' || role === 'user') query.set('role', role)
  const qs = query.toString()
  return httpClient.get(`/users${qs ? `?${qs}` : ''}`)
}

/**
 * Update a user's role ('user' | 'admin') (admin only)
 * @param {string} userId
 * @param {'user' | 'admin'} role
 */
export async function updateAdminUserRoleApi(userId, role) {
  return httpClient.patch(`/users/${encodeURIComponent(userId)}/role`, { role })
}

/**
 * Reset any user's password (admin only)
 * @param {string} userId
 * @param {{ mode?: 'set' | 'email_temp', password?: string, requirePasswordChange?: boolean, sendEmail?: boolean }} payload
 */
export async function resetAdminUserPasswordApi(userId, payload) {
  return httpClient.post(`/users/${encodeURIComponent(userId)}/reset-password`, payload)
}

/**
 * Delete a non-admin user account by id (admin only)
 * @param {string} userId
 */
export async function deleteAdminUserApi(userId) {
  return httpClient.del(`/users/${encodeURIComponent(userId)}`)
}

/**
 * List received inbound emails (admin only)
 * @param {{ limit?: number, cursor?: string, search?: string, to?: string, unreadOnly?: boolean }} params
 */
export async function listAdminEmailsApi({ limit = 50, cursor, search, to, unreadOnly } = {}) {
  const query = new URLSearchParams()
  if (limit) query.set('limit', String(limit))
  if (cursor) query.set('cursor', String(cursor))
  if (search && search.trim()) query.set('search', search.trim())
  if (to && to.trim()) query.set('to', to.trim())
  if (unreadOnly) query.set('unreadOnly', 'true')
  const qs = query.toString()
  return httpClient.get(`/admin/emails${qs ? `?${qs}` : ''}`)
}

/**
 * Fetch a single received inbound email by id (admin only)
 * @param {string} emailId
 */
export async function getAdminEmailApi(emailId) {
  return httpClient.get(`/admin/emails/${encodeURIComponent(emailId)}`)
}

/**
 * Mark an inbound email as read or unread (admin only)
 * @param {string} emailId
 * @param {boolean} isRead
 */
export async function updateAdminEmailReadApi(emailId, isRead) {
  return httpClient.patch(`/admin/emails/${encodeURIComponent(emailId)}/read`, { isRead })
}

/**
 * Delete a received inbound email permanently (admin only)
 * @param {string} emailId
 */
export async function deleteAdminEmailApi(emailId) {
  return httpClient.del(`/admin/emails/${encodeURIComponent(emailId)}`)
}
