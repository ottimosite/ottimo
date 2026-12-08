import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { parseSupabaseHashCallback, parseSupabaseHashError } from '../../services/supabase-callback'
import { consumeReturnTo } from './return-to'

/**
 * Consumes the Supabase verification token the emailed links leave behind.
 * Supabase redirects a clicked verification link to the Site URL with
 * `#access_token=…&type=signup|magiclink` in the fragment. Nothing in the
 * app read that fragment, so the token was dropped and the workspace stayed
 * unreachable even though the address was verified. This component runs on
 * every public page (it is mounted in PublicLayout, which wraps the landing
 * page the links land on), exchanges the token for the HttpOnly session
 * cookie via `auth-callback`, and then takes the user into their workspace —
 * the account dashboard, where they can run a scan or see past scans — or
 * back to the page they were on, when a session expired mid-task and a
 * return-to was stored (issue #345, M10).
 *
 * A stale link matters just as much: Supabase redirects an already-used or
 * expired link to the Site URL with `#error=access_denied&error_code=otp_expired`
 * instead of a token. That hash must route to the auth error page with a way
 * to request a new link — never a silent signed-out homepage.
 * When the URL carries neither a token nor an error it renders nothing.
 */
export function AuthCallbackHandler() {
	const navigate = useNavigate()
	const attempted = useRef(false)
	const [signingIn, setSigningIn] = useState(false)

	useEffect(() => {
		if (attempted.current) return

		// A stale or already-used link: Supabase appends an error hash
		// instead of a token. Route to the error page with a way to
		// request a new link — never leave the user on the homepage
		// signed out with no explanation.
		const hashError = parseSupabaseHashError(window.location.hash)
		if (hashError) {
			attempted.current = true
			window.history.replaceState(null, '', window.location.pathname + window.location.search)
			const code = hashError.errorCode === 'otp_expired' ? 'expired' : 'invalid-or-expired'
			navigate(`/auth/error?code=${code}`, { replace: true })
			return
		}

		const callback = parseSupabaseHashCallback(window.location.hash)
		if (!callback) return
		attempted.current = true
		setSigningIn(true)

		// The token lives in the fragment, so remove it from the address bar
		// before anything else can copy or leak it.
		window.history.replaceState(null, '', window.location.pathname + window.location.search)

		void (async () => {
			try {
				const response = await fetch('/.netlify/functions/auth-callback', {
					method: 'POST',
					credentials: 'include',
					headers: { 'content-type': 'application/json', accept: 'application/json' },
					body: JSON.stringify({ accessToken: callback.accessToken }),
				})
				if (!response.ok) throw new Error('AUTH_CALLBACK_FAILED')
				setSigningIn(false)
				// A session that expired mid-task stored where the user was:
				// return there instead of always landing on the dashboard
				// (issue #345, M10). Nothing stored means a normal sign-in.
				navigate(consumeReturnTo() ?? '/app/dashboard', { replace: true })
			} catch {
				// The error page is a public page, so this handler stays mounted
				// there: clear the overlay or it would sit on top of the error.
				setSigningIn(false)
				navigate('/auth/error?code=invalid-or-expired', { replace: true })
			}
		})()
	}, [navigate])

	if (!signingIn) return null

	return <main className="auth-state"><span className="eyebrow">Ottimo workspace</span><h1>Signing you in…</h1><p>We are confirming your email address and opening your workspace.</p></main>
}
