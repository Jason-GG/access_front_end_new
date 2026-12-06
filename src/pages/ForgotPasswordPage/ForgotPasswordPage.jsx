import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Button } from '../../components/common/Button'
import { HumanVerification } from '../../components/common/HumanVerification'
import { Input } from '../../components/common/Input'
import { useAuth } from '../../hooks/useAuth'
import { ROUTES } from '../../utils/constants'
import { validateEmail } from '../../utils/validators'
import styles from './ForgotPasswordPage.module.css'

export function ForgotPasswordPage() {
  const { forgotPassword } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()

  const [email, setEmail] = useState('')
  const [emailError, setEmailError] = useState(null)
  const [formError, setFormError] = useState(null)
  const [successMessage, setSuccessMessage] = useState(null)
  const [showVerification, setShowVerification] = useState(false)
  const [sending, setSending] = useState(false)
  const [cooldown, setCooldown] = useState(0)

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 1 ? prev - 1 : 0))
    }, 1000)
    return () => clearInterval(timer)
  }, [cooldown])

  function handleRequestSubmit(event) {
    event.preventDefault()
    const err = validateEmail(email)
    if (err) {
      setEmailError(err)
      setShowVerification(false)
      return
    }
    setEmailError(null)
    setFormError(null)
    setShowVerification(true)
  }

  async function handleSendWithVerificationToken(tokenToConsume) {
    const err = validateEmail(email)
    if (err) {
      setEmailError(err)
      setShowVerification(false)
      return
    }

    setShowVerification(false)
    setEmailError(null)
    setFormError(null)
    setSending(true)
    try {
      const res = await forgotPassword({
        email: email.trim(),
        verificationToken: tokenToConsume,
      })
      setSuccessMessage(
        res?.message ||
          'If an account with that email exists, a one-time temporary password has been sent. Please check your inbox and spam or junk folder.',
      )
      setCooldown(Number(res?.cooldownSeconds) || 60)
    } catch (errObj) {
      setFormError(errObj?.message || 'Unable to send temporary password. Please try again.')
    } finally {
      setSending(false)
    }
  }

  return (
    <section className={styles.card}>
      <p className="eyebrow">Account recovery</p>
      <h1 className={styles.title}>Forgot Password</h1>
      <p className={styles.desc}>
        Enter the email address linked to your account. We will send you a{' '}
        <strong>one-time temporary password</strong> that you can use to sign in and set a new
        password.
      </p>

      <form onSubmit={handleRequestSubmit} noValidate>
        <Input
          id="forgot-email"
          label="Email Address"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          error={emailError}
          onChange={(event) => {
            setEmail(event.target.value)
            if (emailError) setEmailError(null)
            if (formError) setFormError(null)
          }}
        />

        {showVerification && (
          <HumanVerification
            autoFocus
            disabled={sending}
            subtitle="Complete to send temporary password"
            verifyButtonLabel="Verify & Send"
            onVerified={(token) => {
              void handleSendWithVerificationToken(token)
            }}
            onCancel={() => setShowVerification(false)}
          />
        )}

        {successMessage && (
          <div className={styles.successBox} role="status">
            <p>{successMessage}</p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className={styles.returnBtn}
              onClick={() =>
                navigate(ROUTES.login, {
                  replace: true,
                  state: {
                    ...(location.state || {}),
                    notice:
                      'Check your email for the one-time temporary password, then sign in below.',
                  },
                })
              }
            >
              Return to Sign in
            </Button>
          </div>
        )}

        {formError && (
          <p className={styles.formError} role="alert">
            {formError}
          </p>
        )}

        <Button
          type="submit"
          size="lg"
          className={styles.submit}
          disabled={sending || cooldown > 0 || !email.trim()}
        >
          {sending
            ? 'Sending…'
            : cooldown > 0
              ? `Send Temporary Password (${cooldown}s)`
              : 'Send Temporary Password'}
        </Button>
      </form>

      <p className={styles.switch}>
        Remember your password?{' '}
        <Link to={ROUTES.login} state={location.state}>
          Back to Sign in
        </Link>
      </p>
    </section>
  )
}
