/**
 * Minimal logging for Netlify Functions. Function logs are the only
 * server-side observability for the auth flow, and the previous catch-all
 * error handling swallowed every failure into a single error code — so each
 * step logs, and each failure logs the error name and message. Tokens,
 * secrets and request bodies are never logged; callers pass only step names
 * and identifiers (userId, tenantId).
 */
export function describeError(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`
  return `UnknownError: ${String(error)}`
}

export function serverLog(tag: string, message: string): void {
  console.log(`[${tag}] ${message}`)
}
