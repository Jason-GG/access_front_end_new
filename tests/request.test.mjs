import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import {
  ApiError,
  formatHttpErrorMessage,
  refreshAccessToken,
  request,
} from '../src/services/request.js'
import { STORAGE_KEYS } from '../src/utils/constants.js'

function createMemoryStorage() {
  const store = new Map()
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null
    },
    setItem(key, value) {
      store.set(key, String(value))
    },
    removeItem(key) {
      store.delete(key)
    },
    clear() {
      store.clear()
    },
    key(index) {
      return Array.from(store.keys())[index] ?? null
    },
    get length() {
      return store.size
    },
  }
}

function makeResponse(status, body, contentType = 'text/html') {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        return name.toLowerCase() === 'content-type' ? contentType : null
      },
    },
    async json() {
      return typeof body === 'string' ? JSON.parse(body) : body
    },
    async text() {
      return typeof body === 'string' ? body : JSON.stringify(body)
    },
  }
}

describe('request.js transient gateway error handling', () => {
  const originalFetch = globalThis.fetch
  const originalLocalStorage = globalThis.localStorage

  beforeEach(() => {
    globalThis.localStorage = createMemoryStorage()
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
    globalThis.localStorage = originalLocalStorage
  })

  it('formats user-friendly messages for 502, 503, and 504 HTML gateway responses', () => {
    assert.match(formatHttpErrorMessage(502, '<html>502 Bad Gateway</html>'), /temporarily unavailable/i)
    assert.match(formatHttpErrorMessage(503, 'Service Unavailable'), /temporarily unavailable/i)
    assert.match(formatHttpErrorMessage(504, 'Gateway Timeout'), /too long to respond/i)
    assert.equal(formatHttpErrorMessage(409, { error: 'Email is already registered' }), 'Email is already registered')
    assert.equal(formatHttpErrorMessage(500, 'Internal Error'), 'Request failed with status 500')
  })

  it('retries safe GET requests on transient 502/503 and succeeds when backend recovers', async () => {
    let calls = 0
    globalThis.fetch = async () => {
      calls += 1
      if (calls === 1) return makeResponse(502, '<html>502 Bad Gateway</html>')
      if (calls === 2) return makeResponse(503, '<html>503 Service Unavailable</html>')
      return makeResponse(200, { status: 'ok' }, 'application/json')
    }

    const result = await request('/health', {
      method: 'GET',
      skipAuth: true,
      gatewayRetryDelaysMs: [0, 0],
    })

    assert.deepEqual(result, { status: 'ok' })
    assert.equal(calls, 3)
  })

  it('does NOT auto-retry non-idempotent POST requests on 502 and throws friendly ApiError', async () => {
    let calls = 0
    globalThis.fetch = async () => {
      calls += 1
      return makeResponse(502, '<html>502 Bad Gateway</html>')
    }

    await assert.rejects(
      () =>
        request('/auth/send-verification-code', {
          method: 'POST',
          body: { email: 'user@example.com' },
          skipAuth: true,
          gatewayRetryDelaysMs: [0, 0],
        }),
      (err) => {
        assert.ok(err instanceof ApiError)
        assert.equal(err.status, 502)
        assert.match(err.message, /temporarily unavailable/i)
        return true
      },
    )

    assert.equal(calls, 1)
  })

  it('preserves stored tokens when /auth/refresh hits transient 502, but clears them on 401', async () => {
    globalThis.localStorage.setItem(STORAGE_KEYS.accessToken, 'acc-1')
    globalThis.localStorage.setItem(STORAGE_KEYS.refreshToken, 'ref-1')

    globalThis.fetch = async () => makeResponse(502, '<html>502 Bad Gateway</html>')
    const res502 = await refreshAccessToken()
    assert.equal(res502, null)
    assert.equal(globalThis.localStorage.getItem(STORAGE_KEYS.refreshToken), 'ref-1')

    globalThis.fetch = async () => makeResponse(401, { error: 'Invalid refresh token' }, 'application/json')
    const res401 = await refreshAccessToken()
    assert.equal(res401, null)
    assert.equal(globalThis.localStorage.getItem(STORAGE_KEYS.refreshToken), null)
  })
})
