import { httpClient } from '../services/request.js'

/**
 * Auth API layer matching backend-README.md and OpenAPI specification
 */

/**
 * Request a human verification challenge before sending an email verification code
 * @returns {Promise<{ challengeId: string, svgDataUri: string, expiresInSeconds: number }>}
 */
export async function createVerificationChallengeApi() {
  return httpClient.post('/auth/verification-challenge', {}, { skipAuth: true })
}

/**
 * Verify a human verification challenge answer to receive a single-use proof token
 * @param {{ challengeId: string, answer: string, website?: string }} data
 * @returns {Promise<{ verificationToken: string, expiresInSeconds: number }>}
 */
export async function verifyVerificationChallengeApi({ challengeId, answer, website }) {
  return httpClient.post(
    '/auth/verification-challenge/verify',
    {
      challengeId: String(challengeId || '').trim(),
      answer: String(answer || '').trim(),
      ...(website ? { website } : {}),
    },
    { skipAuth: true },
  )
}

/**
 * Send a verification code to the user's email address before registration
 * @param {{ email: string, verificationToken?: string, turnstileToken?: string, website?: string }} data
 * @returns {Promise<{ message: string, cooldownSeconds?: number }>}
 */
export async function sendVerificationCodeApi({ email, verificationToken, turnstileToken, website }) {
  return httpClient.post(
    '/auth/send-verification-code',
    {
      email: email.trim().toLowerCase(),
      ...(verificationToken ? { verificationToken: verificationToken.trim() } : {}),
      ...(turnstileToken ? { turnstileToken: turnstileToken.trim() } : {}),
      ...(website ? { website } : {}),
    },
    { skipAuth: true },
  )
}

/**
 * Register a new guest user with email verification code
 * @param {{ username: string, email: string, password: string, code: string }} data
 * @returns {Promise<{ message: string, user: { id: string, username: string, role: string }, accessToken?: string, refreshToken?: string }>}
 */
export async function registerApi({ username, email, password, code }) {
  return httpClient.post('/auth/register', {
    username: username.trim(),
    email: email.trim().toLowerCase(),
    password,
    code: code?.trim(),
  }, { skipAuth: true })
}

/**
 * Log in an existing verified user
 * @param {{ username: string, password: string }} data
 * @returns {Promise<{ user: { id: string, username: string, role: string }, accessToken: string, refreshToken: string }>}
 */
export async function loginApi({ username, password }) {
  return httpClient.post('/auth/login', {
    username: username.trim(),
    password,
  }, { skipAuth: true })
}

/**
 * Request a one-time temporary password by email (requires human verification token)
 * @param {{ email: string, verificationToken?: string, turnstileToken?: string, website?: string }} data
 * @returns {Promise<{ message: string, cooldownSeconds?: number }>}
 */
export async function forgotPasswordApi({ email, verificationToken, turnstileToken, website }) {
  return httpClient.post(
    '/auth/forgot-password',
    {
      email: email.trim().toLowerCase(),
      ...(verificationToken ? { verificationToken: verificationToken.trim() } : {}),
      ...(turnstileToken ? { turnstileToken: turnstileToken.trim() } : {}),
      ...(website ? { website } : {}),
    },
    { skipAuth: true },
  )
}

/**
 * Complete mandatory password reset after signing in with a temporary password
 * @param {{ newPassword: string }} data
 * @returns {Promise<{ message: string, user: object, accessToken: string, refreshToken: string, mustResetPassword: boolean }>}
 */
export async function completePasswordResetApi({ newPassword }) {
  return httpClient.post('/auth/complete-password-reset', { newPassword })
}

/**
 * Reset password with legacy email token
 * @param {{ token: string, password: string }} data
 * @returns {Promise<{ message: string }>}
 */
export async function resetPasswordWithTokenApi({ token, password }) {
  return httpClient.post(
    '/auth/reset-password',
    { token: token.trim(), password },
    { skipAuth: true },
  )
}

/**
 * Verify user email address with one-time verification token
 * @param {{ token: string }} param0
 * @returns {Promise<{ message: string }>}
 */
export async function verifyEmailApi({ token }) {
  return httpClient.post('/auth/verify-email', {
    token: token.trim(),
  }, { skipAuth: true })
}

/**
 * Verify email using GET request (link clicked from email)
 * @param {string} token
 * @returns {Promise<{ message: string }>}
 */
export async function verifyEmailGetApi(token) {
  return httpClient.get(`/auth/verify-email?token=${encodeURIComponent(token.trim())}`, {
    skipAuth: true,
  })
}

/**
 * Resend verification email
 * @param {{ email: string }} param0
 * @returns {Promise<{ message: string }>}
 */
export async function resendVerificationApi({ email }) {
  return httpClient.post('/auth/resend-verification', {
    email: email.trim().toLowerCase(),
  }, { skipAuth: true })
}

/**
 * Get current authenticated user session details
 * @returns {Promise<{ user: { id: string, username: string, role: string } }>}
 */
export async function getAuthMeApi() {
  return httpClient.get('/auth/me')
}

/**
 * Get own full profile with stats & email verification status
 * @returns {Promise<{ user: { id: string, username: string, email: string, role: string, emailVerifiedAt: string|null, createdAt: string, stats?: object } }>}
 */
export async function getUserProfileApi() {
  return httpClient.get('/users/me')
}

/**
 * Get full profile including recent games, dashboard, and insights
 */
export async function getFullProfileApi() {
  return httpClient.get('/users/profile')
}

/**
 * Update own user profile (username, email, password)
 * @param {{ username?: string, email?: string, currentPassword?: string, newPassword?: string }} payload
 */
export async function updateUserProfileApi(payload) {
  return httpClient.patch('/users/me', payload)
}

/**
 * Rotate current session tokens
 * @param {{ refreshToken: string }} param0
 * @returns {Promise<{ user: object, accessToken: string, refreshToken: string }>}
 */
export async function refreshSessionApi({ refreshToken }) {
  return httpClient.post('/auth/refresh', { refreshToken }, { skipAuth: true })
}

/**
 * Revoke refresh token and log out on backend
 * @param {{ refreshToken: string }} param0
 * @returns {Promise<{ message: string }>}
 */
export async function logoutApi({ refreshToken }) {
  return httpClient.post('/auth/logout', { refreshToken })
}

