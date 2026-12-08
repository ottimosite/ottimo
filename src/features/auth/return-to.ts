/**
 * Return-to for re-authentication (issue #345, M10).
 *
 * When a session expires mid-task, the user is routed to /signin and must
 * come back to the exact place they left — the audit run page, so the run
 * reattaches to the same job (audit-start is idempotent, PR #334). The
 * sign-in itself is an email round-trip, so the target cannot travel in
 * router state: it is stored here, in localStorage, and consumed exactly
 * once by whichever sign-in completion runs first (AuthCallbackHandler for
 * the implicit-hash flow, ProtectedWorkspace on the next authenticated
 * render for the token-hash form flow, which lands on /app/dashboard via
 * a server redirect).
 *
 * Only in-app workspace paths are ever stored or honoured — never an
 * external URL, and never a public page. A stored target older than an
 * hour is discarded, so an abandoned expiry does not hijack a later,
 * unrelated sign-in.
 */
export const RETURN_TO_KEY = 'ottimo:return-to'

export const RETURN_TO_MAX_AGE_MS = 60 * 60 * 1000

export function isReturnToPath(path: string): boolean {
  return path.startsWith('/app/')
}

export function saveReturnTo(path: string): void {
  if (!isReturnToPath(path)) return
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(RETURN_TO_KEY, JSON.stringify({ path, savedAt: Date.now() }))
  } catch {
    // Storage may be unavailable (private mode, quota). Sign-in still
    // works — the user just lands on the dashboard instead of resuming.
  }
}

export function clearReturnTo(): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.removeItem(RETURN_TO_KEY)
  } catch {
    // Nothing to do: the key is already gone or storage is unavailable.
  }
}

/**
 * Reads and removes the stored return-to in one step, so it can only ever
 * be honoured once. Returns null when nothing usable is stored.
 */
export function consumeReturnTo(): string | null {
  if (typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(RETURN_TO_KEY)
    if (!raw) return null
    localStorage.removeItem(RETURN_TO_KEY)
    const parsed = JSON.parse(raw) as { path?: unknown; savedAt?: unknown }
    if (typeof parsed.path !== 'string' || !isReturnToPath(parsed.path)) return null
    if (typeof parsed.savedAt !== 'number' || Date.now() - parsed.savedAt > RETURN_TO_MAX_AGE_MS) return null
    return parsed.path
  } catch {
    return null
  }
}
