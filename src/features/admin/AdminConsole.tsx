import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AdminAuditInbox } from '@ottimo/admin-console'
import '@ottimo/admin-console/style.css'
import { useAuth } from '../auth/AuthBoundary'
import type { AccountSummary } from '../../services/supabase-accounts'
import './AdminConsole.css'

function formatDate(value: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(date)
}

export function AdminGate({ children }: { children: ReactNode }) {
  const { session, loading, refresh } = useAuth()
  // The cached last-known session can predate an admin grant (role
  // client/absent), and background revalidation failures keep that stale
  // session. Re-check once on mount before declaring the account a
  // non-administrator, so a newly granted admin is not locked out by
  // their own cache.
  const [rechecked, setRechecked] = useState(false)
  const recheckStarted = useRef(false)
  useEffect(() => {
    if (session.role === 'admin' || recheckStarted.current) return
    recheckStarted.current = true
    void refresh().finally(() => setRechecked(true))
  }, [session.role, refresh])

  if (loading || (session.role !== 'admin' && !rechecked)) {
    return <main className="page"><span className="eyebrow">Administrator access</span><h1>Checking your session…</h1></main>
  }

  if (session.role !== 'admin') {
    return (
      <main className="page">
        <span className="eyebrow">Administrator access</span>
        <h1>This area is for administrators.</h1>
        <p>Your account does not have platform administrator access. If you believe this is a mistake, contact the Ottimo team.</p>
        <p><Link className="btn btn-primary" to="/app/dashboard">Back to your workspace</Link></p>
      </main>
    )
  }

  return <>{children}</>
}

export function AdminConsole() {
  const { session } = useAuth()
  const [users, setUsers] = useState<AccountSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string>()
  const [message, setMessage] = useState<string>()
  const [busyUserId, setBusyUserId] = useState<string>()

  const load = useCallback(async () => {
    setLoading(true)
    setError(undefined)
    try {
      const response = await fetch('/.netlify/functions/admin-users', {
        credentials: 'include',
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(10_000),
      })
      if (response.status === 401 || response.status === 403) {
        setError('Administrator access required.')
        setUsers([])
        return
      }
      if (!response.ok) throw new Error('ADMIN_USERS_UNAVAILABLE')
      const payload = await response.json() as { users?: unknown }
      setUsers(Array.isArray(payload.users) ? payload.users as AccountSummary[] : [])
    } catch {
      setError('We could not load the account list.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function changeRole(user: AccountSummary, role: 'admin' | 'client') {
    setBusyUserId(user.userId)
    setMessage(undefined)
    try {
      const response = await fetch('/.netlify/functions/admin-users', {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: role === 'admin' ? 'promote' : 'demote', userId: user.userId }),
      })
      if (!response.ok) {
        const payload = await response.json().catch(() => null) as { error?: string } | null
        setMessage(payload?.error ?? 'That change was not allowed.')
        return
      }
      setMessage(role === 'admin' ? `${user.email} is now an administrator.` : `${user.email} is no longer an administrator.`)
      await load()
    } catch {
      setMessage('Something went wrong. Please try again.')
    } finally {
      setBusyUserId(undefined)
    }
  }

  return (
    <main className="page admin-page">
      <span className="eyebrow">Platform administration</span>
      <h1>Accounts</h1>
      <p>Every client account, their workspace and current platform role.</p>

      {error && <div className="admin-alert" role="alert">{error} <button className="btn btn-secondary" type="button" onClick={() => void load()}>Retry</button></div>}
      {message && <div className="admin-notice" role="status">{message}</div>}

      <div className="admin-table-scroll">
        <table className="admin-table">
          <thead>
            <tr>
              <th scope="col">Account</th>
              <th scope="col">Role</th>
              <th scope="col">Workspace</th>
              <th scope="col">Websites</th>
              <th scope="col">Latest audit</th>
              <th scope="col"><span className="visually-hidden">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {users.map(user => (
              <tr key={user.userId}>
                <td>
                  <strong>{user.email || 'Unnamed account'}</strong>
                  <div className="admin-subtext">
                    {user.emailConfirmedAt ? 'Email confirmed' : 'Email not confirmed'}
                    {' · '}joined {formatDate(user.createdAt)}
                  </div>
                </td>
                <td><span className={user.role === 'admin' ? 'admin-badge admin-badge-admin' : 'admin-badge'}>{user.role}</span></td>
                <td>
                  {user.workspaceName ?? 'No workspace'}
                  {user.workspaceCount > 1 ? ` (+${user.workspaceCount - 1})` : ''}
                </td>
                <td>{user.websiteCount}</td>
                <td>{user.latestAudit ? `${user.latestAudit.status} · ${formatDate(user.latestAudit.createdAt)}` : '—'}</td>
                <td>
                  {user.role === 'admin' ? (
                    <button
                      className="btn btn-secondary"
                      type="button"
                      disabled={busyUserId === user.userId || user.userId === session.userId}
                      onClick={() => void changeRole(user, 'client')}
                    >
                      Remove admin
                    </button>
                  ) : (
                    <button
                      className="btn btn-primary"
                      type="button"
                      disabled={busyUserId === user.userId}
                      onClick={() => void changeRole(user, 'admin')}
                    >
                      Make admin
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {loading ? <p role="status">Loading accounts…</p> : users.length === 0 && !error && <p>No accounts yet.</p>}
      <AdminAuditInbox />
    </main>
  )
}
