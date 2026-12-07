import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { AuthCallbackHandler } from './AuthCallbackHandler'

function token(): string {
	const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url')
	const body = Buffer.from(JSON.stringify({ sub: 'user-1', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')
	return header + '.' + body + '.signature'
}

function LocationSpy() {
	const location = useLocation()
	return <div data-testid="location">{location.pathname}{location.search}</div>
}

function renderHandler(hash: string) {
	window.history.pushState(null, '', '/' + hash)
	return render(
		<MemoryRouter initialEntries={['/']}>
			<AuthCallbackHandler />
			<LocationSpy />
		</MemoryRouter>,
	)
}

describe('AuthCallbackHandler', () => {
	afterEach(() => {
		vi.restoreAllMocks()
		window.history.pushState(null, '', '/')
	})

	it('renders nothing when the URL carries no verification token', () => {
		const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }))
		renderHandler('')
		expect(screen.queryByText(/Signing you in/i)).toBeNull()
		expect(fetchMock).not.toHaveBeenCalled()
	})

	it('exchanges the hash token for a session and enters the workspace', async () => {
		const accessToken = token()
		const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ authenticated: true }), { status: 200 }))
		renderHandler(`#access_token=${accessToken}&expires_in=3600&token_type=bearer&type=signup`)

		expect(screen.getByText(/Signing you in/i)).toBeInTheDocument()
		await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
			'/.netlify/functions/auth-callback',
			expect.objectContaining({
				method: 'POST',
				body: JSON.stringify({ accessToken }),
			}),
		))
		await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/app/audits/new'))
		// The token must not linger in the address bar once it has been used.
		expect(window.location.hash).toBe('')
	})

	it('sends an invalid token to the auth error page and clears the signing-in overlay', async () => {
		vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ error: 'expired' }), { status: 401 }))
		renderHandler(`#access_token=${token()}&expires_in=3600&token_type=bearer&type=magiclink`)

		expect(screen.getByText(/Signing you in/i)).toBeInTheDocument()
		await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/auth/error?code=invalid-or-expired'))
		// The error page is a public page, so this handler stays mounted there:
		// the overlay must clear instead of sitting on top of the error.
		expect(screen.queryByText(/Signing you in/i)).toBeNull()
	})
})
