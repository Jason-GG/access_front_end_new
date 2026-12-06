import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  deleteAdminEmailApi,
  getAdminEmailApi,
  listAdminEmailsApi,
  updateAdminEmailReadApi,
} from '../../api/adminApi'
import { Button } from '../../components/common/Button'
import { ROUTES } from '../../utils/constants'
import { cx, formatDateTime } from '../../utils/helpers'
import styles from './AdminEmailsPage.module.css'

const READ_FILTERS = [
  { key: 'all', label: 'All Mail' },
  { key: 'unread', label: 'Unread' },
]

function formatBytes(bytes) {
  const value = Number(bytes)
  if (!Number.isFinite(value) || value <= 0) return '0 B'
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
  return `${(value / (1024 * 1024)).toFixed(2)} MB`
}

/**
 * Wraps untrusted email HTML inside an isolated srcDoc document with a strict
 * CSP that blocks scripts, forms, frames, and external network requests.
 * Rendered inside <iframe sandbox="" referrerPolicy="no-referrer">.
 */
function buildSandboxedEmailSrcDoc(htmlBody) {
  const safeHtml = String(htmlBody || '')
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<meta\b[^>]*http-equiv\s*=\s*["']?content-security-policy["']?[^>]*>/gi, '')
  return [
    '<!DOCTYPE html>',
    '<html><head><meta charset="utf-8" />',
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:;" />',
    '<style>body{margin:16px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-size:14px;line-height:1.6;color:#111;background:#fff;word-break:break-word;}img{max-width:100%;height:auto;}pre,code{white-space:pre-wrap;word-break:break-word;}a{color:#0a7281;}</style>',
    '</head><body>',
    safeHtml,
    '</body></html>',
  ].join('')
}

export function AdminEmailsPage() {
  const [emails, setEmails] = useState([])
  const [nextCursor, setNextCursor] = useState(null)
  const [summary, setSummary] = useState({ totalCount: 0, unreadCount: 0, recipients: [] })
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)

  const [readFilter, setReadFilter] = useState('all')
  const [recipientFilter, setRecipientFilter] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')

  const [selectedId, setSelectedId] = useState(null)
  const [selectedEmail, setSelectedEmail] = useState(null)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [viewMode, setViewMode] = useState('text')

  const [actionBusy, setActionBusy] = useState(false)
  const [statusMessage, setStatusMessage] = useState(null)
  const [errorMessage, setErrorMessage] = useState(null)

  const fetchEmails = useCallback(
    async ({ cursor = null, append = false } = {}) => {
      if (append) {
        setLoadingMore(true)
      } else {
        setLoading(true)
      }
      setErrorMessage(null)

      try {
        const res = await listAdminEmailsApi({
          limit: 50,
          cursor: cursor || undefined,
          search: appliedSearch || undefined,
          to: recipientFilter || undefined,
          unreadOnly: readFilter === 'unread',
        })
        const incoming = Array.isArray(res?.emails) ? res.emails : []
        setEmails((prev) => {
          if (!append) return incoming
          const seen = new Set(prev.map((item) => item.id))
          return [...prev, ...incoming.filter((item) => !seen.has(item.id))]
        })
        setNextCursor(res?.nextCursor || null)
        if (res?.summary) {
          setSummary(res.summary)
        }
      } catch (err) {
        setErrorMessage(err?.message || 'Failed to load received emails.')
      } finally {
        setLoading(false)
        setLoadingMore(false)
      }
    },
    [appliedSearch, recipientFilter, readFilter],
  )

  useEffect(() => {
    fetchEmails()
  }, [fetchEmails])

  const openEmail = useCallback(async (emailSummary) => {
    if (!emailSummary?.id) return
    setSelectedId(emailSummary.id)
    setLoadingDetail(true)
    setErrorMessage(null)
    setStatusMessage(null)
    setViewMode('text')

    try {
      const res = await getAdminEmailApi(emailSummary.id)
      const detail = res?.email || null
      setSelectedEmail(detail)
      if (detail && !emailSummary.isRead && detail.isRead) {
        setEmails((prev) =>
          prev.map((item) =>
            item.id === detail.id ? { ...item, isRead: true, readAt: detail.readAt } : item,
          ),
        )
        setSummary((prev) => ({
          ...prev,
          unreadCount: Math.max(0, (prev.unreadCount || 0) - 1),
        }))
      }
    } catch (err) {
      setErrorMessage(err?.message || 'Failed to open email.')
    } finally {
      setLoadingDetail(false)
    }
  }, [])

  async function handleToggleRead() {
    if (!selectedEmail?.id || actionBusy) return
    const targetRead = !selectedEmail.isRead
    setActionBusy(true)
    setErrorMessage(null)
    setStatusMessage(null)

    try {
      const res = await updateAdminEmailReadApi(selectedEmail.id, targetRead)
      const updated = res?.email || { ...selectedEmail, isRead: targetRead }
      setSelectedEmail(updated)
      setEmails((prev) =>
        prev.map((item) =>
          item.id === updated.id
            ? { ...item, isRead: updated.isRead, readAt: updated.readAt }
            : item,
        ),
      )
      setSummary((prev) => ({
        ...prev,
        unreadCount: Math.max(0, (prev.unreadCount || 0) + (targetRead ? -1 : 1)),
      }))
      setStatusMessage(targetRead ? 'Marked as read.' : 'Marked as unread.')
    } catch (err) {
      setErrorMessage(err?.message || 'Failed to update read status.')
    } finally {
      setActionBusy(false)
    }
  }

  async function handleDeleteEmail() {
    if (!selectedEmail?.id || actionBusy) return
    const confirmed = window.confirm(
      `Permanently delete email "${selectedEmail.subject || '(No subject)'}" from ${selectedEmail.fromAddress}?`,
    )
    if (!confirmed) return

    setActionBusy(true)
    setErrorMessage(null)
    setStatusMessage(null)

    try {
      const deletedId = selectedEmail.id
      const wasUnread = !selectedEmail.isRead
      await deleteAdminEmailApi(deletedId)
      setEmails((prev) => prev.filter((item) => item.id !== deletedId))
      setSelectedId(null)
      setSelectedEmail(null)
      setSummary((prev) => ({
        ...prev,
        totalCount: Math.max(0, (prev.totalCount || 1) - 1),
        unreadCount: wasUnread ? Math.max(0, (prev.unreadCount || 1) - 1) : prev.unreadCount,
      }))
      setStatusMessage('Email permanently deleted.')
    } catch (err) {
      setErrorMessage(err?.message || 'Failed to delete email.')
    } finally {
      setActionBusy(false)
    }
  }

  function handleSearchSubmit(event) {
    event.preventDefault()
    setAppliedSearch(searchInput.trim())
  }

  function handleClearFilters() {
    setSearchInput('')
    setAppliedSearch('')
    setRecipientFilter('')
    setReadFilter('all')
  }

  const sandboxedSrcDoc = useMemo(() => {
    if (!selectedEmail?.htmlBody) return ''
    return buildSandboxedEmailSrcDoc(selectedEmail.htmlBody)
  }, [selectedEmail?.htmlBody])

  const headerEntries = useMemo(() => {
    if (!selectedEmail?.headers || typeof selectedEmail.headers !== 'object') return []
    return Object.entries(selectedEmail.headers)
  }, [selectedEmail?.headers])

  const recipients = Array.isArray(summary?.recipients) ? summary.recipients : []

  return (
    <div className={styles.page}>
      <section className={styles.heroBand}>
        <div className="container">
          <div className={styles.heroHeader}>
            <div className={styles.heroCopy}>
              <p className="eyebrow">Administration · Admin Only</p>
              <h1 className={styles.title}>Admin Email Inbox</h1>
              <p className={styles.subtitle}>
                Restricted to administrators. View inbound emails routed to{' '}
                <strong>@achess.vip</strong> (such as <code>support@achess.vip</code> and{' '}
                <code>dmarc@achess.vip</code>) via Cloudflare Email Routing.{' '}
                <Link to={ROUTES.adminUsers} className={styles.inlineLink}>
                  Manage Admin Users →
                </Link>
              </p>
            </div>

            <div className={styles.summaryGrid}>
              <div className={styles.summaryCard}>
                <span className={styles.summaryLabel}>Total Received</span>
                <span className={styles.summaryValue}>{summary.totalCount ?? 0}</span>
              </div>
              <div
                className={cx(
                  styles.summaryCard,
                  (summary.unreadCount ?? 0) > 0 && styles.summaryCardTeal,
                )}
              >
                <span className={styles.summaryLabel}>Unread</span>
                <span className={styles.summaryValue}>{summary.unreadCount ?? 0}</span>
              </div>
              <div className={styles.summaryCard}>
                <span className={styles.summaryLabel}>Addresses</span>
                <span className={styles.summaryValue}>{recipients.length}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="band band--canvas">
        <div className="container">
          <div className={styles.card}>
            <div className={styles.toolbar}>
              <div className={styles.filterGroup} role="tablist" aria-label="Filter inbox">
                {READ_FILTERS.map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={readFilter === tab.key}
                    className={cx(
                      styles.filterPill,
                      readFilter === tab.key && styles.filterPillActive,
                    )}
                    onClick={() => setReadFilter(tab.key)}
                  >
                    {tab.label}
                  </button>
                ))}

                {recipients.length > 0 && (
                  <select
                    aria-label="Filter by recipient address"
                    className={styles.recipientSelect}
                    value={recipientFilter}
                    onChange={(event) => setRecipientFilter(event.target.value)}
                  >
                    <option value="">All @achess.vip addresses</option>
                    {recipients.map((entry) => (
                      <option key={entry.address} value={entry.address}>
                        {entry.address} ({entry.count})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <form className={styles.searchGroup} onSubmit={handleSearchSubmit}>
                <input
                  type="search"
                  className={styles.searchInput}
                  placeholder="Search sender, subject, or text…"
                  aria-label="Search received emails"
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                />
                <Button type="submit" variant="secondary" size="sm">
                  Search
                </Button>
                {(appliedSearch || recipientFilter || readFilter !== 'all') && (
                  <Button type="button" variant="secondary" size="sm" onClick={handleClearFilters}>
                    Reset
                  </Button>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => fetchEmails()}
                  disabled={loading}
                >
                  {loading ? 'Refreshing…' : 'Refresh'}
                </Button>
              </form>
            </div>

            {statusMessage && (
              <p className={styles.statusBanner} role="status">
                {statusMessage}
              </p>
            )}
            {errorMessage && (
              <p className={styles.errorBanner} role="alert">
                {errorMessage}
              </p>
            )}

            <div className={styles.splitLayout}>
              <aside className={styles.listPane} aria-label="Received email list">
                {loading && emails.length === 0 ? (
                  <div className={styles.emptyState}>Loading inbox…</div>
                ) : emails.length === 0 ? (
                  <div className={styles.emptyState}>
                    <p className={styles.emptyTitle}>No emails found</p>
                    <p className={styles.emptyCopy}>
                      Inbound messages routed via your Cloudflare Email Worker to{' '}
                      <code>/api/webhooks/inbound-email</code> will appear here automatically.
                    </p>
                  </div>
                ) : (
                  <>
                    <ul className={styles.emailList}>
                      {emails.map((item) => {
                        const isSelected = item.id === selectedId
                        return (
                          <li key={item.id}>
                            <button
                              type="button"
                              className={cx(
                                styles.emailRow,
                                !item.isRead && styles.emailRowUnread,
                                isSelected && styles.emailRowSelected,
                              )}
                              onClick={() => openEmail(item)}
                            >
                              <div className={styles.rowTop}>
                                <span className={styles.senderLine}>
                                  {!item.isRead && (
                                    <span className={styles.unreadDot} aria-label="Unread" />
                                  )}
                                  {item.fromName || item.fromAddress}
                                </span>
                                <span className={styles.timestamp}>
                                  {formatDateTime(item.receivedAt)}
                                </span>
                              </div>
                              <div className={styles.rowSubject}>
                                {item.subject || '(No subject)'}
                              </div>
                              {item.preview && (
                                <div className={styles.rowPreview}>{item.preview}</div>
                              )}
                              <div className={styles.rowMeta}>
                                <span className={styles.recipientTag}>To: {item.toAddress}</span>
                                {item.attachmentCount > 0 && (
                                  <span className={styles.attachmentTag}>
                                    {item.attachmentCount} attachment
                                    {item.attachmentCount === 1 ? '' : 's'}
                                  </span>
                                )}
                              </div>
                            </button>
                          </li>
                        )
                      })}
                    </ul>

                    {nextCursor && (
                      <div className={styles.loadMoreWrap}>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => fetchEmails({ cursor: nextCursor, append: true })}
                          disabled={loadingMore}
                        >
                          {loadingMore ? 'Loading more…' : 'Load older emails'}
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </aside>

              <section className={styles.detailPane} aria-label="Selected email viewer">
                {loadingDetail ? (
                  <div className={styles.emptyState}>Loading message…</div>
                ) : !selectedEmail ? (
                  <div className={styles.emptyState}>
                    <p className={styles.emptyTitle}>Select an email to read</p>
                    <p className={styles.emptyCopy}>
                      Choose a message from the left list to inspect its contents, security
                      headers, and attachments.
                    </p>
                  </div>
                ) : (
                  <article className={styles.reader}>
                    <header className={styles.readerHeader}>
                      <div className={styles.readerTitleRow}>
                        <h2 className={styles.readerSubject}>
                          {selectedEmail.subject || '(No subject)'}
                        </h2>
                        <div className={styles.readerActions}>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={handleToggleRead}
                            disabled={actionBusy}
                          >
                            {selectedEmail.isRead ? 'Mark Unread' : 'Mark Read'}
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={handleDeleteEmail}
                            disabled={actionBusy}
                          >
                            Delete
                          </Button>
                        </div>
                      </div>

                      <dl className={styles.metaGrid}>
                        <div className={styles.metaItem}>
                          <dt>From</dt>
                          <dd>
                            {selectedEmail.fromName ? (
                              <>
                                <strong>{selectedEmail.fromName}</strong>{' '}
                                <span>&lt;{selectedEmail.fromAddress}&gt;</span>
                              </>
                            ) : (
                              selectedEmail.fromAddress
                            )}
                          </dd>
                        </div>
                        <div className={styles.metaItem}>
                          <dt>To</dt>
                          <dd>{selectedEmail.toAddress}</dd>
                        </div>
                        <div className={styles.metaItem}>
                          <dt>Received</dt>
                          <dd>
                            {formatDateTime(selectedEmail.receivedAt)} ·{' '}
                            {formatBytes(selectedEmail.sizeBytes)}
                          </dd>
                        </div>
                        {selectedEmail.messageId && (
                          <div className={styles.metaItem}>
                            <dt>Message-ID</dt>
                            <dd className={styles.monoText}>{selectedEmail.messageId}</dd>
                          </div>
                        )}
                      </dl>

                      {Array.isArray(selectedEmail.attachments) &&
                        selectedEmail.attachments.length > 0 && (
                          <div className={styles.attachmentsBar}>
                            <span className={styles.attachmentsLabel}>Attachments (metadata):</span>
                            {selectedEmail.attachments.map((att, idx) => (
                              <span key={`${att.filename}-${idx}`} className={styles.attachmentChip}>
                                {att.filename} ({att.mimeType}, {formatBytes(att.size)})
                              </span>
                            ))}
                          </div>
                        )}
                    </header>

                    <div className={styles.viewTabs}>
                      <button
                        type="button"
                        className={cx(styles.viewTab, viewMode === 'text' && styles.viewTabActive)}
                        onClick={() => setViewMode('text')}
                      >
                        Plain Text
                      </button>
                      {selectedEmail.htmlBody && (
                        <button
                          type="button"
                          className={cx(
                            styles.viewTab,
                            viewMode === 'html' && styles.viewTabActive,
                          )}
                          onClick={() => setViewMode('html')}
                        >
                          HTML (Sandboxed)
                        </button>
                      )}
                    </div>

                    <div className={styles.bodyWrap}>
                      {viewMode === 'html' && selectedEmail.htmlBody ? (
                        <iframe
                          className={styles.htmlFrame}
                          title={`Sandboxed email preview: ${selectedEmail.subject || 'message'}`}
                          sandbox=""
                          referrerPolicy="no-referrer"
                          srcDoc={sandboxedSrcDoc}
                        />
                      ) : selectedEmail.textBody ? (
                        <pre className={styles.plainBody}>{selectedEmail.textBody}</pre>
                      ) : selectedEmail.htmlBody ? (
                        <div className={styles.noPlainNote}>
                          This email only includes an HTML body. Switch to{' '}
                          <button
                            type="button"
                            className={styles.switchLink}
                            onClick={() => setViewMode('html')}
                          >
                            HTML (Sandboxed)
                          </button>{' '}
                          to view it safely.
                        </div>
                      ) : (
                        <p className={styles.emptyCopy}>(Empty message body)</p>
                      )}
                    </div>

                    {headerEntries.length > 0 && (
                      <details className={styles.headersDetails}>
                        <summary className={styles.headersSummary}>
                          Technical Headers ({headerEntries.length})
                        </summary>
                        <dl className={styles.headersList}>
                          {headerEntries.map(([key, value]) => (
                            <div key={key} className={styles.headerRow}>
                              <dt>{key}</dt>
                              <dd>{value}</dd>
                            </div>
                          ))}
                        </dl>
                      </details>
                    )}
                  </article>
                )}
              </section>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
