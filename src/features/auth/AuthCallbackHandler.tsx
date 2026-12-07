import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { parseSupabaseHashCallback } from '../../services/supabase-callback'

/**
 * Consumes the Supabase verification token the emailed links leave behind.
 * Supabase redirects a clicked verification link to the Site URL with
 * `#access_token=…&type=signup|magiclink` in the fragment. Nothing in the
 * app read that fragment, so the token was dropped and the workspace stayed
 * unreachable even though the address was verified. This component runs on
 * every public page (it is mounted in PublicLayout, which wraps the landing
 * page the links land on), exchanges the token for the HttpOnly session
 * cookie via `auth-callback`, and then takes the user into the workspace.
 * When the URL carries no verification token it renders nothing.
 */
export function AuthCallbackHandler() {
	const navigate = useNavigate()
	const attempted = useRef(false)
	const [signingIn, setSigningIn] = useState(false)

	useEffect(() => {
		if (attempted.current) return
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
				navigate('/app/audits/new', { replace: true })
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
