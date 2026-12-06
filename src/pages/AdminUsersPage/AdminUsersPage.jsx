import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  deleteAdminUserApi,
  listAdminUsersApi,
  resetAdminUserPasswordApi,
  updateAdminUserRoleApi,
} from '../../api/adminApi'
import { Button } from '../../components/common/Button'
import { Modal } from '../../components/common/Modal'
import { useAuth } from '../../hooks/useAuth'
import { cx, formatDateTime, normalizeUserRole } from '../../utils/helpers'
import styles from './AdminUsersPage.module.css'

const TEMP_PWD_UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
const TEMP_PWD_LOWER = 'abcdefghjkmnpqrstuvwxyz'
const TEMP_PWD_DIGITS = '23456789'
const TEMP_PWD_ALL = `${TEMP_PWD_UPPER}${TEMP_PWD_LOWER}${TEMP_PWD_DIGITS}`

function secureRandomIndex(max) {
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    const arr = new Uint32Array(1)
    window.crypto.getRandomValues(arr)
    return arr[0] % max
  }
  return Math.floor(Math.random() * max)
}

function generateClientTemporaryPassword(length = 12) {
  const chars = [
    TEMP_PWD_UPPER[secureRandomIndex(TEMP_PWD_UPPER.length)],
    TEMP_PWD_LOWER[secureRandomIndex(TEMP_PWD_LOWER.length)],
    TEMP_PWD_DIGITS[secureRandomIndex(TEMP_PWD_DIGITS.length)],
  ]
  while (chars.length < length) {
    chars.push(TEMP_PWD_ALL[secureRandomIndex(TEMP_PWD_ALL.length)])
  }
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = secureRandomIndex(i + 1)
    const tmp = chars[i]
    chars[i] = chars[j]
    chars[j] = tmp
  }
  return chars.join('')
}

const ROLE_FILTERS = [
  { key: 'all', label: 'All Members' },
  { key: 'admin', label: 'Admins' },
  { key: 'user', label: 'Users' },
]

export function AdminUsersPage() {
  const { user: currentUser, refreshUser } = useAuth()

  const [users, setUsers] = useState([])
  const [nextCursor, setNextCursor] = useState(null)
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)

  const [searchInput, setSearchInput] = useState('')
  const [roleFilter, setRoleFilter] = useState('all')

  const [pendingUserId, setPendingUserId] = useState(null)
  const [statusMessage, setStatusMessage] = useState(null)
  const [errorMessage, setErrorMessage] = useState(null)

  // Admin password reset modal state
  const [resetTarget, setResetTarget] = useState(null)
  const [resetMode, setResetMode] = useState('set')
  const [resetPasswordInput, setResetPasswordInput] = useState('')
  const [resetConfirmInput, setResetConfirmInput] = useState('')
  const [showResetPassword, setShowResetPassword] = useState(false)
  const [requireResetOnLogin, setRequireResetOnLogin] = useState(true)
  const [sendResetEmail, setSendResetEmail] = useState(false)
  const [resetSubmitting, setResetSubmitting] = useState(false)
  const [resetError, setResetError] = useState(null)
  const [copiedPassword, setCopiedPassword] = useState(false)

  const fetchUsers = useCallback(async ({ cursor = null, append = false } = {}) => {
    if (append) {
      setLoadingMore(true)
    } else {
      setLoading(true)
    }
    setErrorMessage(null)
    try {
      const res = await listAdminUsersApi({
        limit: 100,
        cursor: cursor || undefined,
      })
      const incoming = Array.isArray(res?.users)
        ? res.users.map((u) => ({
            ...u,
            role: normalizeUserRole(u.role),
            score: typeof u.score === 'number' ? u.score : 500,
          }))
        : []

      setUsers((prev) => {
        if (!append) return incoming
        const existingIds = new Set(prev.map((item) => item.id))
        const uniqueIncoming = incoming.filter((item) => !existingIds.has(item.id))
        return [...prev, ...uniqueIncoming]
      })
      setNextCursor(res?.nextCursor || null)
      if (res?.summary) {
        setSummary(res.summary)
      }
    } catch (err) {
      setErrorMessage(err?.message || 'Failed to load club members.')
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }, [])

  useEffect(() => {
    fetchUsers()
  }, [fetchUsers])

  const stats = useMemo(() => {
    const totalUsers = summary?.totalUsers ?? users.length
    const adminCount =
      summary?.adminCount ?? users.filter((u) => normalizeUserRole(u.role) === 'admin').length
    const userCount = summary?.userCount ?? Math.max(0, totalUsers - adminCount)
    const verifiedCount =
      summary?.verifiedCount ?? users.filter((u) => Boolean(u.emailVerifiedAt)).length
    return { totalUsers, adminCount, userCount, verifiedCount }
  }, [summary, users])

  const filteredUsers = useMemo(() => {
    const query = searchInput.trim().toLowerCase()
    return users
      .filter((member) => {
        const normalized = normalizeUserRole(member.role)
        if (roleFilter === 'admin' && normalized !== 'admin') return false
        if (roleFilter === 'user' && normalized !== 'user') return false
        if (!query) return true
        const uname = String(member.username || '').toLowerCase()
        const mail = String(member.email || '').toLowerCase()
        const uid = String(member.id || '').toLowerCase()
        return uname.includes(query) || mail.includes(query) || uid.includes(query)
      })
      .sort((a, b) => {
        const aAdmin = normalizeUserRole(a.role) === 'admin' ? 0 : 1
        const bAdmin = normalizeUserRole(b.role) === 'admin' ? 0 : 1
        if (aAdmin !== bAdmin) return aAdmin - bAdmin
        return String(a.username || '').localeCompare(String(b.username || ''))
      })
  }, [users, roleFilter, searchInput])

  async function handleRoleChange(targetUser, nextRole) {
    if (!targetUser?.id) return
    const currentRole = normalizeUserRole(targetUser.role)
    if (currentRole === nextRole) return

    if (String(targetUser.id) === String(currentUser?.id) && nextRole !== 'admin') {
      setErrorMessage('You cannot remove your own admin role.')
      return
    }

    if (nextRole === 'user' && currentRole === 'admin') {
      const confirmed = window.confirm(
        `Remove admin privileges from "${targetUser.username}" and set their role back to "user"?`,
      )
      if (!confirmed) return
    }

    setPendingUserId(targetUser.id)
    setStatusMessage(null)
    setErrorMessage(null)

    try {
      const res = await updateAdminUserRoleApi(targetUser.id, nextRole)
      const updatedRole = normalizeUserRole(res?.user?.role || nextRole)

      setUsers((prev) =>
        prev.map((item) =>
          item.id === targetUser.id
            ? {
                ...item,
                ...(res?.user || {}),
                role: updatedRole,
              }
            : item,
        ),
      )

      setSummary((prev) => {
        if (!prev) return prev
        const delta = updatedRole === 'admin' ? 1 : -1
        const nextAdminCount = Math.max(0, (prev.adminCount || 0) + delta)
        return {
          ...prev,
          adminCount: nextAdminCount,
          userCount: Math.max(0, (prev.totalUsers || 0) - nextAdminCount),
        }
      })

      setStatusMessage(
        updatedRole === 'admin'
          ? `Granted admin role to ${targetUser.username}.`
          : `Changed ${targetUser.username}'s role to user.`,
      )
    } catch (err) {
      setErrorMessage(err?.message || `Failed to update role for ${targetUser.username}.`)
    } finally {
      setPendingUserId(null)
    }
  }

  function openResetModal(targetUser) {
    const isSelfTarget = String(targetUser.id) === String(currentUser?.id)
    setResetTarget(targetUser)
    setResetMode('set')
    setResetPasswordInput('')
    setResetConfirmInput('')
    setShowResetPassword(false)
    setRequireResetOnLogin(!isSelfTarget)
    setSendResetEmail(false)
    setResetError(null)
    setCopiedPassword(false)
  }

  function closeResetModal() {
    if (resetSubmitting) return
    setResetTarget(null)
    setResetError(null)
    setCopiedPassword(false)
  }

  function handleGenerateTempPassword() {
    const generated = generateClientTemporaryPassword(12)
    setResetPasswordInput(generated)
    setResetConfirmInput(generated)
    setShowResetPassword(true)
    setResetError(null)
    setCopiedPassword(false)
  }

  async function handleCopyGeneratedPassword() {
    if (!resetPasswordInput) return
    try {
      await navigator.clipboard.writeText(resetPasswordInput)
      setCopiedPassword(true)
      setTimeout(() => setCopiedPassword(false), 2000)
    } catch {
      // Clipboard API unavailable; user can copy manually from visible field
    }
  }

  async function handleResetPasswordSubmit(event) {
    event.preventDefault()
    if (!resetTarget?.id) return

    setResetError(null)
    let payload
    if (resetMode === 'email_temp') {
      if (!resetTarget.email) {
        setResetError('This user does not have an email address on file.')
        return
      }
      payload = { mode: 'email_temp' }
    } else {
      if (!resetPasswordInput || resetPasswordInput.length < 8) {
        setResetError('Password must be at least 8 characters.')
        return
      }
      if (resetPasswordInput.length > 128) {
        setResetError('Password cannot exceed 128 characters.')
        return
      }
      if (resetPasswordInput !== resetConfirmInput) {
        setResetError('Password and confirmation do not match.')
        return
      }
      payload = {
        mode: 'set',
        password: resetPasswordInput,
        requirePasswordChange: requireResetOnLogin,
        sendEmail: Boolean(resetTarget.email) && sendResetEmail,
      }
    }

    setResetSubmitting(true)
    setStatusMessage(null)
    setErrorMessage(null)
    try {
      const res = await resetAdminUserPasswordApi(resetTarget.id, payload)
      setUsers((prev) =>
        prev.map((item) =>
          item.id === resetTarget.id
            ? {
                ...item,
                mustResetPassword: Boolean(res?.mustResetPassword),
              }
            : item,
        ),
      )
      setStatusMessage(res?.message || `Password reset for ${resetTarget.username}.`)
      const wasSelf = String(resetTarget.id) === String(currentUser?.id)
      setResetTarget(null)
      if (wasSelf && res?.mustResetPassword) {
        await refreshUser()
      }
    } catch (err) {
      setResetError(err?.message || `Failed to reset password for ${resetTarget.username}.`)
    } finally {
      setResetSubmitting(false)
    }
  }

  async function handleDeleteUser(targetUser) {
    if (!targetUser?.id) return
    if (normalizeUserRole(targetUser.role) === 'admin') {
      setErrorMessage('Admin accounts cannot be deleted directly. Change their role to user first.')
      return
    }
    const confirmed = window.confirm(
      `Permanently delete user "${targetUser.username}"? This action cannot be undone.`,
    )
    if (!confirmed) return

    setPendingUserId(targetUser.id)
    setStatusMessage(null)
    setErrorMessage(null)

    try {
      await deleteAdminUserApi(targetUser.id)
      setUsers((prev) => prev.filter((item) => item.id !== targetUser.id))
      setSummary((prev) => {
        if (!prev) return prev
        const nextTotal = Math.max(0, (prev.totalUsers || 1) - 1)
        const wasVerified = Boolean(targetUser.emailVerifiedAt)
        return {
          ...prev,
          totalUsers: nextTotal,
          userCount: Math.max(0, nextTotal - (prev.adminCount || 0)),
          verifiedCount: wasVerified
            ? Math.max(0, (prev.verifiedCount || 1) - 1)
            : prev.verifiedCount,
        }
      })
      setStatusMessage(`Deleted user "${targetUser.username}".`)
    } catch (err) {
      setErrorMessage(err?.message || `Failed to delete ${targetUser.username}.`)
    } finally {
      setPendingUserId(null)
    }
  }

  return (
    <div className={styles.page}>
      <section className={styles.heroBand}>
        <div className="container">
          <div className={styles.heroHeader}>
            <div className={styles.heroCopy}>
              <p className="eyebrow">Administration</p>
              <h1 className={styles.title}>Admin User Management</h1>
              <p className={styles.subtitle}>
                Restricted to administrators. Define which members hold the{' '}
                <strong>admin</strong> role — all accounts default to the{' '}
                <strong>user</strong> role.
              </p>
            </div>

            <div className={styles.summaryGrid}>
              <div className={styles.summaryCard}>
                <span className={styles.summaryLabel}>Total Members</span>
                <span className={styles.summaryValue}>{stats.totalUsers}</span>
              </div>
              <div className={cx(styles.summaryCard, styles.summaryCardTeal)}>
                <span className={styles.summaryLabel}>Admins</span>
                <span className={styles.summaryValue}>{stats.adminCount}</span>
              </div>
              <div className={styles.summaryCard}>
                <span className={styles.summaryLabel}>Users</span>
                <span className={styles.summaryValue}>{stats.userCount}</span>
              </div>
              <div className={styles.summaryCard}>
                <span className={styles.summaryLabel}>Verified</span>
                <span className={styles.summaryValue}>{stats.verifiedCount}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="band band--canvas">
        <div className="container">
          <div className={styles.card}>
            <div className={styles.toolbar}>
              <div className={styles.filterGroup} role="tablist" aria-label="Filter by role">
                {ROLE_FILTERS.map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={roleFilter === tab.key}
                    className={cx(
                      styles.filterPill,
                      roleFilter === tab.key && styles.filterPillActive,
                    )}
                    onClick={() => setRoleFilter(tab.key)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className={styles.toolbarRight}>
                <input
                  type="search"
                  className={styles.searchInput}
                  placeholder="Search username, email, or ID…"
                  aria-label="Search users"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => fetchUsers()}
                  disabled={loading}
                >
                  {loading ? 'Refreshing…' : 'Refresh'}
                </Button>
              </div>
            </div>

            {statusMessage && (
              <div className={styles.successBanner} role="status">
                ✓ {statusMessage}
              </div>
            )}
            {errorMessage && (
              <div className={styles.errorBanner} role="alert">
                {errorMessage}
              </div>
            )}

            {loading ? (
              <div className={styles.emptyState}>Loading club members…</div>
            ) : filteredUsers.length === 0 ? (
              <div className={styles.emptyState}>
                No members match your current filter.
              </div>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Member</th>
                      <th>Email & Verification</th>
                      <th>Score</th>
                      <th>Joined</th>
                      <th>Role</th>
                      <th className={styles.actionsHeader}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.map((member) => {
                      const role = normalizeUserRole(member.role)
                      const isTargetAdmin = role === 'admin'
                      const isSelf = String(member.id) === String(currentUser?.id)
                      const isBusy = pendingUserId === member.id
                      const initial =
                        String(member.username || 'U')
                          .trim()
                          .charAt(0)
                          .toUpperCase() || 'U'

                      return (
                        <tr
                          key={member.id}
                          className={cx(isTargetAdmin && styles.adminRow)}
                        >
                          <td>
                            <div className={styles.memberCell}>
                              <span
                                className={cx(
                                  styles.avatar,
                                  isTargetAdmin && styles.avatarAdmin,
                                )}
                                aria-hidden="true"
                              >
                                {initial}
                              </span>
                              <div className={styles.memberInfo}>
                                <div className={styles.memberNameRow}>
                                  <span className={styles.memberName}>
                                    {member.username}
                                  </span>
                                  {isSelf && <span className={styles.youTag}>You</span>}
                                  {member.mustResetPassword && (
                                    <span className={styles.resetPendingTag}>Reset Required</span>
                                  )}
                                </div>
                                <span className={styles.memberId}>{member.id}</span>
                              </div>
                            </div>
                          </td>

                          <td>
                            <div className={styles.emailCell}>
                              <span className={styles.emailText}>
                                {member.email || '—'}
                              </span>
                              {member.emailVerifiedAt ? (
                                <span className={styles.verifiedPill}>✓ Verified</span>
                              ) : (
                                <span className={styles.unverifiedPill}>Unverified</span>
                              )}
                            </div>
                          </td>

                          <td>
                            <span className={styles.scoreBadge}>
                              ★ {typeof member.score === 'number' ? member.score : 500} pts
                            </span>
                          </td>

                          <td className={styles.dateCell}>
                            {member.createdAt ? formatDateTime(member.createdAt) : '—'}
                          </td>

                          <td>
                            <span
                              className={cx(
                                styles.roleBadge,
                                isTargetAdmin ? styles.roleAdmin : styles.roleUser,
                              )}
                            >
                              {role}
                            </span>
                          </td>

                          <td className={styles.actionsCell}>
                            <div className={styles.actionButtons}>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className={styles.resetPwdBtn}
                                disabled={isBusy}
                                onClick={() => openResetModal(member)}
                              >
                                Reset Password
                              </Button>
                              {isTargetAdmin ? (
                                isSelf ? (
                                  <span className={styles.selfProtectedNote}>
                                    Active Admin
                                  </span>
                                ) : (
                                  <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    disabled={isBusy}
                                    onClick={() => handleRoleChange(member, 'user')}
                                  >
                                    {isBusy ? 'Updating…' : 'Set as User'}
                                  </Button>
                                )
                              ) : (
                                <>
                                  <Button
                                    type="button"
                                    variant="teal"
                                    size="sm"
                                    disabled={isBusy}
                                    onClick={() => handleRoleChange(member, 'admin')}
                                  >
                                    {isBusy ? 'Updating…' : 'Make Admin'}
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="danger"
                                    size="sm"
                                    disabled={isBusy}
                                    onClick={() => handleDeleteUser(member)}
                                  >
                                    Delete
                                  </Button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {nextCursor && (
              <div className={styles.loadMoreRow}>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={loadingMore}
                  onClick={() => fetchUsers({ cursor: nextCursor, append: true })}
                >
                  {loadingMore ? 'Loading more…' : 'Load more members'}
                </Button>
              </div>
            )}
          </div>
        </div>
      </section>

      <Modal
        open={Boolean(resetTarget)}
        title="Reset User Password"
        onClose={closeResetModal}
      >
        {resetTarget && (
          <form className={styles.resetForm} onSubmit={handleResetPasswordSubmit} noValidate>
            <div className={styles.resetTargetBox}>
              <div className={styles.resetTargetTop}>
                <strong>{resetTarget.username}</strong>
                <span
                  className={cx(
                    styles.roleBadge,
                    normalizeUserRole(resetTarget.role) === 'admin'
                      ? styles.roleAdmin
                      : styles.roleUser,
                  )}
                >
                  {normalizeUserRole(resetTarget.role)}
                </span>
              </div>
              <span className={styles.resetTargetEmail}>
                {resetTarget.email || 'No email address on file'}
              </span>
            </div>

            <div className={styles.modeTabs} role="tablist" aria-label="Password reset method">
              <button
                type="button"
                role="tab"
                aria-selected={resetMode === 'set'}
                className={cx(styles.modeTab, resetMode === 'set' && styles.modeTabActive)}
                onClick={() => {
                  setResetMode('set')
                  setResetError(null)
                }}
              >
                Set Password
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={resetMode === 'email_temp'}
                disabled={!resetTarget.email}
                title={
                  !resetTarget.email
                    ? 'User has no email address on file'
                    : 'Generate and email a temporary password'
                }
                className={cx(styles.modeTab, resetMode === 'email_temp' && styles.modeTabActive)}
                onClick={() => {
                  setResetMode('email_temp')
                  setResetError(null)
                }}
              >
                Email Temp Password
              </button>
            </div>

            {resetMode === 'set' ? (
              <>
                <div className={styles.modalField}>
                  <div className={styles.modalFieldHeader}>
                    <label htmlFor="admin-reset-password" className={styles.modalLabel}>
                      New / Temporary Password
                    </label>
                    <div className={styles.modalInlineLinks}>
                      <button
                        type="button"
                        className={styles.inlineLinkBtn}
                        onClick={handleGenerateTempPassword}
                      >
                        Generate
                      </button>
                      {resetPasswordInput && (
                        <button
                          type="button"
                          className={styles.inlineLinkBtn}
                          onClick={handleCopyGeneratedPassword}
                        >
                          {copiedPassword ? 'Copied!' : 'Copy'}
                        </button>
                      )}
                      <button
                        type="button"
                        className={styles.inlineLinkBtn}
                        onClick={() => setShowResetPassword((prev) => !prev)}
                      >
                        {showResetPassword ? 'Hide' : 'Show'}
                      </button>
                    </div>
                  </div>
                  <input
                    id="admin-reset-password"
                    type={showResetPassword ? 'text' : 'password'}
                    className={styles.modalInput}
                    placeholder="At least 8 characters"
                    value={resetPasswordInput}
                    autoComplete="new-password"
                    onChange={(e) => {
                      setResetPasswordInput(e.target.value)
                      if (resetError) setResetError(null)
                    }}
                  />
                </div>

                <div className={styles.modalField}>
                  <label htmlFor="admin-reset-confirm" className={styles.modalLabel}>
                    Confirm Password
                  </label>
                  <input
                    id="admin-reset-confirm"
                    type={showResetPassword ? 'text' : 'password'}
                    className={styles.modalInput}
                    placeholder="Repeat password"
                    value={resetConfirmInput}
                    autoComplete="new-password"
                    onChange={(e) => {
                      setResetConfirmInput(e.target.value)
                      if (resetError) setResetError(null)
                    }}
                  />
                </div>

                <label className={styles.checkboxRow}>
                  <input
                    type="checkbox"
                    checked={requireResetOnLogin}
                    onChange={(e) => setRequireResetOnLogin(e.target.checked)}
                  />
                  <span>Require password change on next sign-in</span>
                </label>

                {resetTarget.email && (
                  <label className={styles.checkboxRow}>
                    <input
                      type="checkbox"
                      checked={sendResetEmail}
                      onChange={(e) => setSendResetEmail(e.target.checked)}
                    />
                    <span>Also email this password to {resetTarget.email}</span>
                  </label>
                )}
              </>
            ) : (
              <p className={styles.emailModeInfo}>
                A strong 12-character temporary password will be generated on the server and emailed
                to <strong>{resetTarget.email}</strong>. Active sessions for{' '}
                <strong>{resetTarget.username}</strong> will be signed out and they will be required
                to set a new password on their next sign-in.
              </p>
            )}

            {resetError && (
              <div className={styles.modalError} role="alert">
                {resetError}
              </div>
            )}

            <div className={styles.modalActions}>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={closeResetModal}
                disabled={resetSubmitting}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={resetSubmitting}
              >
                {resetSubmitting
                  ? 'Resetting…'
                  : resetMode === 'email_temp'
                    ? 'Send Temporary Password'
                    : 'Reset Password'}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  )
}
