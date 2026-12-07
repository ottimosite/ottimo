export interface SupabaseHashCallback {
  accessToken: string
  expiresInSeconds: number
  type: string
}

/**
 * Reads the verification result Supabase appends to the Site URL when a
 * "Confirm your email address" or "Your sign-in link" email is clicked:
 * `https://<site>/#access_token=…&expires_in=3600&token_type=bearer&type=signup`
 * (or `type=magiclink`). The default Supabase email templates use this
 * implicit flow, so the access token arrives in the URL fragment — never in
 * a query string the server could read — and the app has to consume it.
 * Returns null when the hash carries no usable verification token.
 */
export function parseSupabaseHashCallback(hash: string): SupabaseHashCallback | null {
  if (!hash || !hash.startsWith('#')) return null

  const params = new URLSearchParams(hash.slice(1))
  const accessToken = params.get('access_token') ?? ''
  if (!accessToken || accessToken.split('.').length !== 3) return null

  const tokenType = params.get('token_type')
  if (tokenType !== null && tokenType !== 'bearer') return null

  const expiresIn = Number(params.get('expires_in') ?? '')
  const type = params.get('type') ?? ''

  return {
    accessToken,
    expiresInSeconds: Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 0,
    type,
  }
}
