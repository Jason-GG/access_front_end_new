import { STORAGE_KEYS } from '../utils/constants.js'

export const AUTH_SESSION_EVENT = 'achess:session-updated'

function notifySessionUpdated() {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(new CustomEvent(AUTH_SESSION_EVENT))
    } catch {
      // ignore event dispatch errors
    }
  }
}

const DEV_HOST = 'https://achess-dev.wguan.dpdns.org'
const PROD_HOST = '/api'

const isProd =
  (typeof import.meta.env !== 'undefined' && (import.meta.env.PROD || import.meta.env.MODE === 'production')) ||
  false
const defaultRemoteHost = isProd ? PROD_HOST : DEV_HOST

// In development, default to '/api' to leverage the Vite dev proxy (avoiding CORS issues).
// In production (or if VITE_API_BASE_URL is explicitly set), uses the resolved host.
const DEFAULT_API_BASE =
  typeof import.meta.env !== 'undefined' && import.meta.env.DEV ? '/api' : defaultRemoteHost
export const API_BASE_URL =
  (typeof import.meta.env !== 'undefined' && import.meta.env.VITE_API_BASE_URL) || DEFAULT_API_BASE

export function getWebSocketBaseUrl() {
  if (typeof import.meta.env !== 'undefined' && import.meta.env.VITE_WS_BASE_URL) {
    return import.meta.env.VITE_WS_BASE_URL.replace(/\/+$/, '')
  }
  const base = API_BASE_URL.replace(/\/+$/, '')
  if (/^https?:\/\//i.test(base)) {
    return base.replace(/^http/i, 'ws')
  }
  if (typeof import.meta.env !== 'undefined' && import.meta.env.DEV) {
    return isProd ? 'wss://achess.vip/api' : 'wss://achess-dev.wguan.dpdns.org'
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${protocol}//${window.location.host}${base}`
}

const TRANSIENT_GATEWAY_STATUSES = new Set([502, 503])
const SAFE_RETRY_METHODS = new Set(['GET', 'HEAD'])
const DEFAULT_GATEWAY_RETRY_DELAYS_MS = [800, 1600]

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function formatHttpErrorMessage(status, data) {
  if (typeof data === 'object' && data !== null && (data.error || data.message)) {
    return data.error || data.message
  }
  if (status === 502 || status === 503) {
    return 'Service is temporarily unavailable. Please wait a few seconds and try again.'
  }
  if (status === 504) {
    return 'The server took too long to respond. Please try again.'
  }
  return `Request failed with status ${status}`
}

export class ApiError extends Error {
  constructor(message, status, data = null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.data = data
    this.isEmailNotVerified =
      status === 403 &&
      (Boolean(data?.error && /email.*verified/i.test(data.error)) ||
        /email.*verified/i.test(message))
  }
}

let activeRefreshPromise = null

function isJwtExpiringSoon(token, bufferSeconds = 30) {
  if (!token || typeof token !== 'string') return true
  try {
    const parts = token.split('.')
    if (parts.length !== 3) return false
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
    const payload = JSON.parse(atob(padded))
    if (typeof payload?.exp !== 'number') return false
    return Date.now() >= (payload.exp - bufferSeconds) * 1000
  } catch {
    return false
  }
}

export async function refreshAccessToken() {
  if (activeRefreshPromise) return activeRefreshPromise
  const refreshToken = getStoredRefreshToken()
  if (!refreshToken) {
    clearStoredTokens()
    return null
  }
  const base = API_BASE_URL.replace(/\/+$/, '')
  activeRefreshPromise = (async () => {
    try {
      const refreshRes = await fetch(`${base}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ refreshToken }),
      })
      if (!refreshRes.ok) {
        if (refreshRes.status === 400 || refreshRes.status === 401 || refreshRes.status === 403) {
          clearStoredTokens()
        }
        return null
      }
      const session = await refreshRes.json()
      storeTokens(session.accessToken, session.refreshToken)
      if (session.user) {
        let existingUser = null
        try {
          const rawExisting = localStorage.getItem(STORAGE_KEYS.session)
          existingUser = rawExisting ? JSON.parse(rawExisting) : null
        } catch {
          existingUser = null
        }
        const mergedUser = {
          ...(existingUser || {}),
          ...session.user,
        }
        const resolvedUsername =
          mergedUser.username ||
          mergedUser.handle ||
          (mergedUser.email ? String(mergedUser.email).split('@')[0] : '') ||
          ''
        mergedUser.username = resolvedUsername
        mergedUser.handle = resolvedUsername || 'Player'
        localStorage.setItem(STORAGE_KEYS.session, JSON.stringify(mergedUser))
      }
      notifySessionUpdated()
      return session.accessToken || null
    } catch {
      return null
    } finally {
      activeRefreshPromise = null
    }
  })()
  return activeRefreshPromise
}

export async function ensureFreshAccessToken() {
  const token = getStoredAccessToken()
  if (token && !isJwtExpiringSoon(token, 30)) {
    return token
  }
  if (getStoredRefreshToken()) {
    return refreshAccessToken()
  }
  if (token && isJwtExpiringSoon(token, 0)) {
    clearStoredTokens()
    return null
  }
  return token
}

export function getStoredAccessToken() {
  try {
    return localStorage.getItem(STORAGE_KEYS.accessToken) || null
  } catch {
    return null
  }
}

export function getStoredRefreshToken() {
  try {
    return localStorage.getItem(STORAGE_KEYS.refreshToken) || null
  } catch {
    return null
  }
}

export function storeTokens(accessToken, refreshToken) {
  try {
    if (accessToken) localStorage.setItem(STORAGE_KEYS.accessToken, accessToken)
    if (refreshToken) localStorage.setItem(STORAGE_KEYS.refreshToken, refreshToken)
  } catch {
    // ignore storage quota errors
  }
}

export function clearStoredChessStates() {
  try {
    localStorage.removeItem(STORAGE_KEYS.foxPracticeState)
    localStorage.removeItem(STORAGE_KEYS.chessPracticeState)
    const keysToRemove = []
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i)
      if (k && k.startsWith(STORAGE_KEYS.roomStatePrefix)) {
        keysToRemove.push(k)
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k))
  } catch {
    // ignore
  }
}

function hasStoredSessionOrPracticeKey(key) {
  if (!key) return false
  if (key === STORAGE_KEYS.foxPracticeState || key === STORAGE_KEYS.chessPracticeState) {
    return true
  }
  try {
    return Boolean(
      getStoredAccessToken() ||
        getStoredRefreshToken() ||
        localStorage.getItem(STORAGE_KEYS.session),
    )
  } catch {
    return false
  }
}

export function loadTokenScopedState(key) {
  if (!hasStoredSessionOrPracticeKey(key)) return null
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export function saveTokenScopedState(key, value) {
  if (!hasStoredSessionOrPracticeKey(key)) return
  try {
    if (value == null) {
      localStorage.removeItem(key)
    } else {
      localStorage.setItem(key, JSON.stringify(value))
    }
  } catch {
    // ignore storage quota errors
  }
}

export function clearStoredTokens() {
  try {
    localStorage.removeItem(STORAGE_KEYS.accessToken)
    localStorage.removeItem(STORAGE_KEYS.refreshToken)
    localStorage.removeItem(STORAGE_KEYS.session)
    clearStoredChessStates()
    notifySessionUpdated()
  } catch {
    // ignore
  }
}

/**
 * Core HTTP request handler
 */
export async function request(endpoint, options = {}) {
  const {
    method = 'GET',
    headers = {},
    body,
    token: customToken,
    skipAuth = false,
    retryOnAuthFailure = true,
    retryOnGatewayError,
    gatewayRetryDelaysMs = DEFAULT_GATEWAY_RETRY_DELAYS_MS,
    ...customConfig
  } = options

  const normalizedMethod = String(method || 'GET').toUpperCase()
  const shouldRetryGateway =
    typeof retryOnGatewayError === 'boolean'
      ? retryOnGatewayError
      : SAFE_RETRY_METHODS.has(normalizedMethod)

  const resolvedHeaders = {
    Accept: 'application/json',
    ...headers,
  }

  if (body && !(body instanceof FormData) && !resolvedHeaders['Content-Type']) {
    resolvedHeaders['Content-Type'] = 'application/json'
  }

  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`
  const base = API_BASE_URL.replace(/\/+$/, '')
  const url = `${base}${cleanEndpoint}`

  // Handle 401 Token Refresh (include /auth/me, exclude unauthenticated auth endpoints)
  const canRefreshEndpoint =
    !skipAuth &&
    cleanEndpoint !== '/auth/refresh' &&
    cleanEndpoint !== '/auth/login' &&
    cleanEndpoint !== '/auth/register' &&
    cleanEndpoint !== '/auth/send-verification-code' &&
    cleanEndpoint !== '/auth/send-code' &&
    cleanEndpoint !== '/auth/verification-challenge' &&
    cleanEndpoint !== '/auth/verification-challenge/verify' &&
    cleanEndpoint !== '/auth/forgot-password' &&
    cleanEndpoint !== '/auth/reset-password' &&
    cleanEndpoint !== '/auth/verify-email' &&
    cleanEndpoint !== '/auth/resend-verification'

  if (!skipAuth) {
    let token = customToken || getStoredAccessToken()
    if (!customToken && canRefreshEndpoint && token && isJwtExpiringSoon(token, 15)) {
      const refreshed = await ensureFreshAccessToken()
      if (refreshed) token = refreshed
    }
    if (token) {
      resolvedHeaders.Authorization = `Bearer ${token}`
    }
  }

  const fetchConfig = {
    method: normalizedMethod,
    headers: resolvedHeaders,
    body: body && typeof body === 'object' && !(body instanceof FormData) ? JSON.stringify(body) : body,
    ...customConfig,
  }

  let response
  const retryDelays = shouldRetryGateway ? gatewayRetryDelaysMs : []
  for (let attempt = 0; attempt <= retryDelays.length; attempt += 1) {
    try {
      response = await fetch(url, fetchConfig)
    } catch (networkError) {
      throw new ApiError(
        networkError.message || 'Network connection failed. Please check your internet or backend status.',
        0,
      )
    }
    if (
      shouldRetryGateway &&
      TRANSIENT_GATEWAY_STATUSES.has(response.status) &&
      attempt < retryDelays.length
    ) {
      await sleep(retryDelays[attempt])
      continue
    }
    break
  }

  if (response.status === 401 && retryOnAuthFailure && canRefreshEndpoint) {
    const newToken = await refreshAccessToken()
    if (newToken) {
      return request(endpoint, {
        ...options,
        token: newToken,
        retryOnAuthFailure: false,
      })
    }
    throw new ApiError('Session expired. Please sign in again.', 401)
  }

  let data = null
  const contentType = response.headers.get('content-type') || ''
  if (contentType.includes('application/json')) {
    try {
      data = await response.json()
    } catch {
      data = null
    }
  } else {
    try {
      data = await response.text()
    } catch {
      data = null
    }
  }

  if (!response.ok) {
    const errorMessage = formatHttpErrorMessage(response.status, data)
    throw new ApiError(errorMessage, response.status, data)
  }

  return data
}

export const httpClient = {
  get: (endpoint, options) => request(endpoint, { ...options, method: 'GET' }),
  post: (endpoint, body, options) => request(endpoint, { ...options, method: 'POST', body }),
  put: (endpoint, body, options) => request(endpoint, { ...options, method: 'PUT', body }),
  patch: (endpoint, body, options) => request(endpoint, { ...options, method: 'PATCH', body }),
  del: (endpoint, options) => request(endpoint, { ...options, method: 'DELETE' }),
}

