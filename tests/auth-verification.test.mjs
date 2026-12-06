import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import {
  createVerificationChallengeApi,
  sendVerificationCodeApi,
  verifyVerificationChallengeApi,
} from '../src/api/authApi.js'
import { sendVerificationCode } from '../src/services/authService.js'
import { ApiError } from '../src/services/request.js'

function makeJsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        return name.toLowerCase() === 'content-type' ? 'application/json' : null
      },
    },
    async json() {
      return body
    },
    async text() {
      return JSON.stringify(body)
    },
  }
}

describe('auth verification challenge & send-code API', () => {
  const originalFetch = globalThis.fetch

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('requests a human verification challenge without auth headers', async () => {
    let capturedUrl = ''
    let capturedConfig = null
    globalThis.fetch = async (url, config) => {
      capturedUrl = url
      capturedConfig = config
      return makeJsonResponse(200, {
        challengeId: 'ch-123',
        svgDataUri: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
        expiresInSeconds: 300,
      })
    }

    const res = await createVerificationChallengeApi()
    assert.match(capturedUrl, /\/auth\/verification-challenge$/)
    assert.equal(capturedConfig.method, 'POST')
    assert.equal(capturedConfig.headers.Authorization, undefined)
    assert.equal(res.challengeId, 'ch-123')
  })

  it('verifies a challenge answer and returns a single-use verificationToken', async () => {
    let capturedBody = null
    globalThis.fetch = async (_url, config) => {
      capturedBody = JSON.parse(config.body)
      return makeJsonResponse(200, {
        verificationToken: 'a'.repeat(64),
        expiresInSeconds: 300,
      })
    }

    const res = await verifyVerificationChallengeApi({
      challengeId: ' ch-123 ',
      answer: ' K7P4M ',
    })
    assert.deepEqual(capturedBody, { challengeId: 'ch-123', answer: 'K7P4M' })
    assert.equal(res.verificationToken.length, 64)
  })

  it('forwards normalized email and verificationToken when sending verification code', async () => {
    let capturedBody = null
    globalThis.fetch = async (_url, config) => {
      capturedBody = JSON.parse(config.body)
      return makeJsonResponse(200, {
        message: 'Verification code sent.',
        cooldownSeconds: 60,
      })
    }

    const token = 'b'.repeat(64)
    const res = await sendVerificationCode({
      email: '  Player@Example.COM ',
      verificationToken: ` ${token} `,
    })
    assert.deepEqual(capturedBody, {
      email: 'player@example.com',
      verificationToken: token,
    })
    assert.equal(res.cooldownSeconds, 60)
  })

  it('preserves retryAfterSeconds and error code on 429 cooldown responses', async () => {
    globalThis.fetch = async () =>
      makeJsonResponse(429, {
        error: 'Please wait 42 seconds before requesting another verification code.',
        code: 'EMAIL_COOLDOWN',
        retryAfterSeconds: 42,
      })

    await assert.rejects(
      () =>
        sendVerificationCodeApi({
          email: 'player@example.com',
          verificationToken: 'c'.repeat(64),
        }),
      (err) => {
        assert.ok(err instanceof ApiError)
        assert.equal(err.status, 429)
        assert.equal(err.data?.code, 'EMAIL_COOLDOWN')
        assert.equal(err.data?.retryAfterSeconds, 42)
        return true
      },
    )
  })
})
