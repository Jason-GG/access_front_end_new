import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '../../components/common/Button'
import { Input } from '../../components/common/Input'
import { Loader } from '../../components/common/Loader'
import { useAuth } from '../../hooks/useAuth'
import * as authService from '../../services/authService'
import { ROUTES } from '../../utils/constants'
import { validateConfirmPassword, validatePassword } from '../../utils/validators'
import styles from './ResetPasswordPage.module.css'

export function ResetPasswordPage() {
  const { user, loading, completePasswordReset, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()

  const tokenFromUrl = (searchParams.get('token') || '').trim()
  const isTokenMode = Boolean(tokenFromUrl) && !user?.mustResetPassword
  const from = location.state?.from?.pathname || ROUTES.play

  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState(null)
  const [submitting, setSubmitting] = useState(false)

  if (loading && !tokenFromUrl) {
    return <Loader label="Checking your session…" full />
  }

  if (!isTokenMode && !user) {
    return <Navigate to={ROUTES.login} replace state={location.state} />
  }

  if (!isTokenMode && user && !user.mustResetPassword) {
    return <Navigate to={from} replace />
  }

  async function handleSubmit(event) {
    event.preventDefault()
    const nextErrors = {
      newPassword: validatePassword(newPassword),
      confirmPassword: validateConfirmPassword(newPassword, confirmPassword),
    }
    setErrors(nextErrors)
    if (nextErrors.newPassword || nextErrors.confirmPassword) return

    setSubmitting(true)
    setFormError(null)
    try {
      if (isTokenMode) {
        await authService.resetPasswordWithToken({
          token: tokenFromUrl,
          password: newPassword,
        })
        navigate(ROUTES.login, {
          replace: true,
          state: { notice: 'Your password has been reset. You can now sign in with your new password.' },
        })
      } else {
        await completePasswordReset({ newPassword })
        navigate(from, { replace: true })
      }
    } catch (err) {
      setFormError(err?.message || 'Unable to update your password. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleSignOut() {
    await logout()
    navigate(ROUTES.login, { replace: true })
  }

  return (
    <section className={styles.card}>
      <p className="eyebrow">Password security</p>
      <h1 className={styles.title}>Set New Password</h1>

      {!isTokenMode && user && (
        <div className={styles.notice} role="status">
          Signed in as <strong>{user.username}</strong> with a temporary password. Choose a new
          password before continuing.
        </div>
      )}

      {isTokenMode && (
        <p className={styles.desc}>Enter and confirm a new password for your account.</p>
      )}

      <form onSubmit={handleSubmit} noValidate>
        <Input
          id="reset-new-password"
          label="New Password"
          type="password"
          autoComplete="new-password"
          value={newPassword}
          error={errors.newPassword}
          hint="At least 8 characters."
          onChange={(event) => {
            setNewPassword(event.target.value)
            if (errors.newPassword) setErrors((prev) => ({ ...prev, newPassword: null }))
          }}
        />

        <Input
          id="reset-confirm-password"
          label="Confirm New Password"
          type="password"
          autoComplete="new-password"
          value={confirmPassword}
          error={errors.confirmPassword}
          onChange={(event) => {
            setConfirmPassword(event.target.value)
            if (errors.confirmPassword) setErrors((prev) => ({ ...prev, confirmPassword: null }))
          }}
        />

        {formError && (
          <p className={styles.formError} role="alert">
            {formError}
          </p>
        )}

        <Button type="submit" size="lg" className={styles.submit} disabled={submitting}>
          {submitting ? 'Updating password…' : 'Update Password & Continue'}
        </Button>
      </form>

      {!isTokenMode ? (
        <p className={styles.switch}>
          Want to use a different account?{' '}
          <button type="button" className={styles.linkButton} onClick={handleSignOut}>
            Sign out
          </button>
        </p>
      ) : (
        <p className={styles.switch}>
          <Link to={ROUTES.login}>Back to Sign in</Link>
        </p>
      )}
    </section>
  )
}
