import { useCallback, useEffect, useRef, useState } from 'react'
import {
  createVerificationChallenge,
  verifyVerificationChallenge,
} from '../../services/authService'
import { Button } from './Button'
import styles from './HumanVerification.module.css'

/**
 * Interactive server-verified human verification widget.
 * Users must solve the challenge before the parent "Verify Code" button unlocks.
 */
export function HumanVerification({
  verifiedToken,
  onVerified,
  onReset,
  onCancel,
  resetSignal = 0,
  disabled = false,
  autoFocus = false,
  subtitle = 'Complete to send code',
  verifyButtonLabel = 'Verify',
}) {
  const [challenge, setChallenge] = useState(null)
  const [answer, setAnswer] = useState('')
  const [honeypot, setHoneypot] = useState('')
  const [loading, setLoading] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [error, setError] = useState(null)
  const expiryTimerRef = useRef(null)
  const inputRef = useRef(null)
  const mountedRef = useRef(true)

  const clearExpiryTimer = useCallback(() => {
    if (expiryTimerRef.current) {
      clearTimeout(expiryTimerRef.current)
      expiryTimerRef.current = null
    }
  }, [])

  const loadChallenge = useCallback(async () => {
    clearExpiryTimer()
    setLoading(true)
    setError(null)
    setAnswer('')
    try {
      const next = await createVerificationChallenge()
      if (!mountedRef.current) return
      setChallenge(next)
    } catch (err) {
      if (!mountedRef.current) return
      setChallenge(null)
      setError(err?.message || 'Unable to load security verification. Please click Refresh.')
    } finally {
      if (mountedRef.current) {
        setLoading(false)
      }
    }
  }, [clearExpiryTimer])

  useEffect(() => {
    mountedRef.current = true
    loadChallenge()
    return () => {
      mountedRef.current = false
      clearExpiryTimer()
    }
  }, [loadChallenge, clearExpiryTimer])

  useEffect(() => {
    if (autoFocus && challenge && !loading && !verifiedToken) {
      inputRef.current?.focus()
    }
  }, [autoFocus, challenge, loading, verifiedToken])

  // Reload a fresh challenge when parent consumes or invalidates a verification token.
  const prevResetRef = useRef(resetSignal)
  useEffect(() => {
    if (resetSignal !== prevResetRef.current) {
      prevResetRef.current = resetSignal
      loadChallenge()
    }
  }, [resetSignal, loadChallenge])

  async function handleVerify() {
    if (verifying || loading || disabled) return
    if (!challenge?.challengeId) {
      await loadChallenge()
      return
    }
    const trimmed = answer.trim()
    if (!trimmed) {
      setError('Enter the characters shown in the image to verify.')
      return
    }

    setVerifying(true)
    setError(null)
    try {
      const result = await verifyVerificationChallenge({
        challengeId: challenge.challengeId,
        answer: trimmed,
        website: honeypot,
      })
      if (!mountedRef.current) return
      const token = result?.verificationToken
      if (!token) {
        setError('Verification did not complete. Please refresh and try again.')
        return
      }
      onVerified?.(token, result.expiresInSeconds)

      // Automatically reset slightly before server TTL expires so the user never submits a stale token.
      const expiresSec = Number(result.expiresInSeconds || 300)
      const refreshMs = Math.max(15, expiresSec - 15) * 1000
      clearExpiryTimer()
      expiryTimerRef.current = setTimeout(() => {
        if (!mountedRef.current) return
        onReset?.()
        loadChallenge()
      }, refreshMs)
    } catch (err) {
      if (!mountedRef.current) return
      const msg = err?.message || 'Verification failed. Please try again.'
      setError(msg)
      if (err?.data?.locked || err?.data?.code === 'CHALLENGE_EXPIRED' || err?.data?.code === 'CHALLENGE_INVALID') {
        await loadChallenge()
        if (mountedRef.current) {
          setError(msg)
        }
      }
    } finally {
      if (mountedRef.current) {
        setVerifying(false)
      }
    }
  }

  function handleKeyDown(event) {
    if (event.key === 'Enter') {
      event.preventDefault()
      handleVerify()
    }
  }

  function handleResetVerified() {
    clearExpiryTimer()
    onReset?.()
    loadChallenge()
  }

  if (verifiedToken) {
    return (
      <div className={`${styles.box} ${styles.boxVerified}`} role="status">
        <div className={styles.verifiedRow}>
          <span className={styles.verifiedBadge} aria-hidden="true">
            ✓
          </span>
          <div className={styles.verifiedText}>
            <strong>Security verification complete</strong>
            <span>You can now click Verify Code above.</span>
          </div>
          <button
            type="button"
            className={styles.linkBtn}
            onClick={handleResetVerified}
            disabled={disabled}
          >
            Reset
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className={styles.box}>
      <div className={styles.header}>
        <label htmlFor="human-verification-answer" className={styles.label}>
          Security Verification <span className={styles.requiredTag}>{subtitle}</span>
        </label>
        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.linkBtn}
            onClick={loadChallenge}
            disabled={loading || verifying || disabled}
          >
            {loading ? 'Loading…' : 'Refresh'}
          </button>
          {onCancel && (
            <button
              type="button"
              className={styles.cancelBtn}
              onClick={onCancel}
              disabled={verifying || disabled}
            >
              Cancel
            </button>
          )}
        </div>
      </div>

      {/* Visually hidden honeypot field for automated bots */}
      <input
        type="text"
        name="website"
        value={honeypot}
        onChange={(e) => setHoneypot(e.target.value)}
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className={styles.honeypot}
      />

      <div className={styles.challengeRow}>
        <div className={styles.imageFrame}>
          {loading ? (
            <span className={styles.placeholder}>Loading challenge…</span>
          ) : challenge?.svgDataUri ? (
            <img
              src={challenge.svgDataUri}
              alt="Security verification characters"
              className={styles.challengeImg}
              draggable={false}
            />
          ) : (
            <span className={styles.placeholder}>Challenge unavailable</span>
          )}
        </div>

        <div className={styles.controls}>
          <input
            ref={inputRef}
            id="human-verification-answer"
            type="text"
            className={styles.input}
            placeholder="Enter 5 characters"
            value={answer}
            maxLength={8}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="characters"
            spellCheck={false}
            disabled={loading || verifying || disabled || !challenge}
            onChange={(event) => {
              setAnswer(event.target.value.toUpperCase())
              if (error) setError(null)
            }}
            onKeyDown={handleKeyDown}
          />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className={styles.verifyBtn}
            onClick={handleVerify}
            disabled={loading || verifying || disabled || !challenge || !answer.trim()}
          >
            {verifying ? 'Checking…' : verifyButtonLabel}
          </Button>
        </div>
      </div>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
