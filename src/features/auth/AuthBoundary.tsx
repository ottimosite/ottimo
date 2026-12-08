import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

export interface ClientAuthSession {
  authenticated: boolean
  userId?: string
  tenantId?: string
  expiresAt?: string
  role?: 'admin' | 'client'
}

/**
 * How long a foreground session check may run before the loading gate
 * gives up and offers an escape instead of hanging indefinitely.
 * Issue #343 (M8): the check lingered ~10 s live with nothing to click.
 */
export const SESSION_CHECK_TIMEOUT_MS = 10_000

/**
 * Last-known session, cached client-side so a returning user sees the app
 * shell immediately instead of the full-page loading gate on every full
 * document load. This stores only the session metadata the server already
 * returned (authenticated/userId/tenantId/expiresAt/role) — never a token:
 * auth itself stays cookie-based and server-verified, and only a confirmed
 * 401 removes access.
 */
export const SESSION_CACHE_KEY = 'ottimo:last-known-session'

function readCachedSession(): ClientAuthSession | null {
  if (typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(SESSION_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as ClientAuthSession
    if (!parsed || parsed.authenticated !== true) return null
    // A cache entry whose expiry has already passed is stale: fall through
    // to the loading gate instead of flashing the shell for a dead session.
    if (parsed.expiresAt) {
      const expires = Date.parse(parsed.expiresAt)
      if (!Number.isNaN(expires) && expires <= Date.now()) return null
    }
    return parsed
  } catch {
    return null
  }
}

function writeCachedSession(session: ClientAuthSession): void {
  if (typeof localStorage === 'undefined') return
  try {
    if (session.authenticated) localStorage.setItem(SESSION_CACHE_KEY, JSON.stringify(session))
    else localStorage.removeItem(SESSION_CACHE_KEY)
  } catch {
    // Storage may be unavailable (private mode, quota). The gate still works.
  }
}

interface AuthContextValue {
  session: ClientAuthSession
  loading: boolean
  timedOut: boolean
  error?: string
  refresh: (options?: { background?: boolean }) => Promise<void>
  signOut: () => Promise<void>
}

const demoSession: ClientAuthSession = {
  authenticated: true,
  userId: 'demo-user',
  tenantId: 'demo-tenant',
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function requiresAuthentication(environment: { production: boolean; configured: string | undefined; mode: string }): boolean {
  if (environment.mode === 'e2e') return false
  return environment.production || environment.configured === 'true'
}

const authRequired = requiresAuthentication({
  production: import.meta.env.PROD,
  configured: import.meta.env.VITE_AUTH_REQUIRED,
  mode: import.meta.env.MODE,
})
const authLoginUrl = import.meta.env.VITE_AUTH_LOGIN_URL as string | undefined ?? '/signin'

function isAbortError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'name' in error && (error as { name: unknown }).name === 'AbortError'
}

async function readSession(): Promise<ClientAuthSession> {
  if (!authRequired) return demoSession
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), SESSION_CHECK_TIMEOUT_MS)
  try {
    const response = await fetch('/.netlify/functions/auth-session', {
      credentials: 'include',
      headers: { accept: 'application/json' },
      signal: controller.signal,
    })
    if (response.status === 401) return { authenticated: false }
    if (!response.ok) throw new Error('AUTH_SESSION_UNAVAILABLE')
    return await response.json() as ClientAuthSession
  } finally {
    window.clearTimeout(timeout)
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<ClientAuthSession>(() => {
    if (!authRequired) return { authenticated: true }
    return readCachedSession() ?? { authenticated: false }
  })
  const [loading, setLoading] = useState(() => authRequired && readCachedSession() === null)
  const [timedOut, setTimedOut] = useState(false)
  const [error, setError] = useState<string>()

  /**
   * Re-checks the session. Only the initial load (and an explicit retry)
   * gates rendering on `loading`: the 60 s background revalidation must
   * not flip the flag, or the whole workspace unmounts and the
   * "Checking your session…" screen flashes every minute. A background
   * failure also keeps the current session — a transient network blip
   * must not sign the user out — while a returned unauthenticated
   * session (for example an expired cookie) still applies.
   *
   * A foreground check that runs past SESSION_CHECK_TIMEOUT_MS is aborted
   * and lands on the timeout state instead of the sign-in screen: the
   * session may be fine, the check just hung, so the user gets a retry
   * rather than being signed out by a slow network.
   */
  const refresh = useCallback(async (options?: { background?: boolean }) => {
    const background = options?.background ?? false
    if (!background) {
      setLoading(true)
      setError(undefined)
      setTimedOut(false)
    }
    try {
      const next = await readSession()
      writeCachedSession(next)
      setSession(next)
    } catch (error) {
      if (background) {
        // Keep the current session: a transient blip must not sign the user out.
      } else if (isAbortError(error)) {
        setTimedOut(true)
      } else {
        writeCachedSession({ authenticated: false })
        setSession({ authenticated: false })
        setError('We could not confirm your session. Please try again.')
      }
    } finally {
      if (!background) setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!authRequired) return
    // A cached session renders the shell immediately; verify it in the
    // background and gate only on a confirmed 401. Without a cache the
    // first check is foreground and gates on `loading`.
    if (readCachedSession()) {
      void refresh({ background: true })
    } else {
      void refresh()
    }
    const timer = window.setInterval(() => void refresh({ background: true }), 60_000)
    return () => window.clearInterval(timer)
  }, [refresh])

  const signOut = useCallback(async () => {
    writeCachedSession({ authenticated: false })
    if (!authRequired) {
      setSession({ authenticated: false })
      return
    }
    await fetch('/.netlify/functions/auth-signout', { method: 'POST', credentials: 'include' })
    setSession({ authenticated: false })
  }, [])

  const value = useMemo(() => ({ session, loading, timedOut, error, refresh, signOut }), [session, loading, timedOut, error, refresh, signOut])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}

export function ProtectedWorkspace({ children }: { children: ReactNode }) {
  const { session, loading, timedOut, error, refresh } = useAuth()

  // A cached (or just verified) session renders the shell immediately. The
  // background check confirms it; only a confirmed 401 gates it.
  if (session.authenticated) {
    return <>{children}</>
  }

  if (timedOut) {
    return <main className="auth-state"><span className="eyebrow">Ottimo workspace</span><h1>This is taking longer than usual.</h1><p>We could not confirm your session within {SESSION_CHECK_TIMEOUT_MS / 1000} seconds. Your workspace data is still protected — try again, or sign in.</p><div className="hero-actions"><button className="btn btn-primary" type="button" onClick={() => void refresh()}>Try again</button>{authLoginUrl ? <a className="btn btn-secondary" href={authLoginUrl}>Sign in</a> : null}</div></main>
  }

  if (loading) {
    return <main className="auth-state"><span className="eyebrow">Ottimo workspace</span><h1>Checking your session…</h1><p>We are confirming access before loading workspace data.</p><div className="hero-actions">{authLoginUrl ? <a className="btn btn-secondary" href={authLoginUrl}>Sign in</a> : null}</div></main>
  }

  if (!session.authenticated) {
    return <main className="auth-state"><span className="eyebrow">Authentication required</span><h1>Sign in to your Ottimo workspace.</h1><p>{error ?? 'Your session is missing or has expired. Your website data remains protected until access is restored.'}</p><div className="hero-actions">{authLoginUrl ? <a className="btn btn-primary" href={authLoginUrl}>Sign in</a> : <button className="btn btn-primary" type="button" onClick={() => void refresh()}>Try again</button>}</div></main>
  }

  return <>{children}</>
}
