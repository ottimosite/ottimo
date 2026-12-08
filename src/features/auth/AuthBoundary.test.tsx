import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { AuthProvider, ProtectedWorkspace, requiresAuthentication, SESSION_CACHE_KEY, SESSION_CHECK_TIMEOUT_MS } from './AuthBoundary'
import { RETURN_TO_KEY } from './return-to'

describe('authentication boundary', () => {
  it('requires authentication for production builds even when the feature flag is absent', () => {
    expect(requiresAuthentication({ production: true, configured: undefined, mode: 'production' })).toBe(true)
    expect(requiresAuthentication({ production: true, configured: 'false', mode: 'production' })).toBe(true)
    expect(requiresAuthentication({ production: false, configured: 'true', mode: 'development' })).toBe(true)
    expect(requiresAuthentication({ production: false, configured: undefined, mode: 'development' })).toBe(false)
    expect(requiresAuthentication({ production: true, configured: undefined, mode: 'e2e' })).toBe(false)
  })

  it('keeps the local demo workspace available without production auth enabled', () => {
    render(
      <MemoryRouter>
        <AuthProvider>
          <ProtectedWorkspace><div>Protected workspace</div></ProtectedWorkspace>
        </AuthProvider>
      </MemoryRouter>,
    )
    expect(screen.getByText('Protected workspace')).toBeInTheDocument()
  })
})

describe('session revalidation', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
  })

  async function renderAuthenticatedSession() {
    vi.stubEnv('VITE_AUTH_REQUIRED', 'true')
    vi.resetModules()
    const mod = await import('./AuthBoundary')
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ authenticated: true, userId: 'user-1', tenantId: 'tenant-1' }), { status: 200 }),
    )
    render(
      <MemoryRouter>
        <mod.AuthProvider>
          <mod.ProtectedWorkspace><div>Protected workspace</div></mod.ProtectedWorkspace>
        </mod.AuthProvider>
      </MemoryRouter>,
    )
    // Let the initial foreground refresh resolve: the loading screen shows
    // once, then the workspace appears.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(screen.getByText('Protected workspace')).toBeInTheDocument()
    return fetchMock
  }

  it('does not flash the loading screen on the 60 s background refresh', async () => {
    const fetchMock = await renderAuthenticatedSession()
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000)
    })

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(screen.getByText('Protected workspace')).toBeInTheDocument()
    expect(screen.queryByText('Checking your session…')).not.toBeInTheDocument()
  })

  it('keeps the session when a background refresh fails', async () => {
    const fetchMock = await renderAuthenticatedSession()
    fetchMock.mockRejectedValueOnce(new Error('network down'))

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000)
    })

    expect(screen.getByText('Protected workspace')).toBeInTheDocument()
    expect(screen.queryByText('Checking your session…')).not.toBeInTheDocument()
  })
})

describe('session loading timeout and cached session', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    localStorage.clear()
  })

  type FetchImpl = (...args: Parameters<typeof fetch>) => Promise<Response>

  function sessionResponse(session: Record<string, unknown>, status = 200) {
    return new Response(JSON.stringify(session), { status })
  }

  function authenticatedResponse() {
    return sessionResponse({ authenticated: true, userId: 'user-1', tenantId: 'tenant-1' })
  }

  async function renderWithSessionCheck(fetchImpl: FetchImpl) {
    vi.stubEnv('VITE_AUTH_REQUIRED', 'true')
    vi.resetModules()
    const mod = await import('./AuthBoundary')
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(fetchImpl)
    render(
      <MemoryRouter>
        <mod.AuthProvider>
          <mod.ProtectedWorkspace><div>Protected workspace</div></mod.ProtectedWorkspace>
        </mod.AuthProvider>
      </MemoryRouter>,
    )
    return { mod, fetchMock }
  }

  function hangingFetch(): FetchImpl {
    // A fetch that never resolves on its own but honours the abort signal,
    // like a real hung request.
    return (_input, init) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        reject(new DOMException('The operation was aborted.', 'AbortError'))
      })
    })
  }

  function seedCache(session: Record<string, unknown>) {
    localStorage.setItem(SESSION_CACHE_KEY, JSON.stringify(session))
  }

  it('times out after 10 s and offers Try again instead of hanging', async () => {
    const { fetchMock } = await renderWithSessionCheck(hangingFetch())

    // The loading screen shows while the check is in flight, with a sign-in
    // escape that does not wait for the timeout.
    expect(screen.getByText('Checking your session…')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(SESSION_CHECK_TIMEOUT_MS)
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(screen.getByText('This is taking longer than usual.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(screen.queryByText('Checking your session…')).not.toBeInTheDocument()
    // The timeout is not a sign-out: the authentication-required screen stays away.
    expect(screen.queryByText('Sign in to your Ottimo workspace.')).not.toBeInTheDocument()
  })

  it('retries the session check from the timeout state', async () => {
    const { fetchMock } = await renderWithSessionCheck(hangingFetch())

    await act(async () => {
      await vi.advanceTimersByTimeAsync(SESSION_CHECK_TIMEOUT_MS)
    })
    expect(screen.getByText('This is taking longer than usual.')).toBeInTheDocument()

    fetchMock.mockResolvedValueOnce(authenticatedResponse())
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(screen.getByText('Protected workspace')).toBeInTheDocument()
  })

  it('renders the shell immediately from a cached session and verifies in the background', async () => {
    seedCache({ authenticated: true, userId: 'user-1', tenantId: 'tenant-1' })
    const { fetchMock } = await renderWithSessionCheck(() => Promise.resolve(authenticatedResponse()))

    // No loading gate: the shell is there before the background check resolves.
    expect(screen.getByText('Protected workspace')).toBeInTheDocument()
    expect(screen.queryByText('Checking your session…')).not.toBeInTheDocument()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Protected workspace')).toBeInTheDocument()
  })

  it('gates on a confirmed 401 even with a cached session', async () => {
    seedCache({ authenticated: true, userId: 'user-1', tenantId: 'tenant-1' })
    const { fetchMock } = await renderWithSessionCheck(() => Promise.resolve(sessionResponse({ authenticated: false }, 401)))

    expect(screen.getByText('Protected workspace')).toBeInTheDocument()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    // The cached session had existed, so this is an expiry, not a first
    // visit: the gate explains what happened instead of the generic screen.
    expect(screen.getByText('Your session expired.')).toBeInTheDocument()
    expect(screen.queryByText('Sign in to your Ottimo workspace.')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /sign in to resume/i })).toBeInTheDocument()
    expect(localStorage.getItem(SESSION_CACHE_KEY)).toBeNull()
  })

  it('ignores a cached session whose expiry has passed', async () => {
    seedCache({ authenticated: true, userId: 'user-1', tenantId: 'tenant-1', expiresAt: new Date(Date.now() - 1000).toISOString() })
    await renderWithSessionCheck(() => Promise.resolve(authenticatedResponse()))

    // The stale cache does not render the shell: the loading gate shows instead.
    expect(screen.getByText('Checking your session…')).toBeInTheDocument()
    expect(screen.queryByText('Protected workspace')).not.toBeInTheDocument()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(screen.getByText('Protected workspace')).toBeInTheDocument()
  })
})

describe('session expiry mid-task', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    localStorage.clear()
  })

  type FetchImpl = (...args: Parameters<typeof fetch>) => Promise<Response>

  function sessionResponse(session: Record<string, unknown>, status = 200) {
    return new Response(JSON.stringify(session), { status })
  }

  function authenticatedResponse() {
    return sessionResponse({ authenticated: true, userId: 'user-1', tenantId: 'tenant-1' })
  }

  function LocationSpy() {
    const location = useLocation()
    return <div data-testid="location">{location.pathname}{location.search}</div>
  }

  async function renderWorkspace(fetchImpl: FetchImpl, initialEntries: string[] = ['/app/dashboard']) {
    vi.stubEnv('VITE_AUTH_REQUIRED', 'true')
    vi.resetModules()
    const mod = await import('./AuthBoundary')
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(fetchImpl)
    render(
      <MemoryRouter initialEntries={initialEntries}>
        <mod.AuthProvider>
          <mod.ProtectedWorkspace><div>Protected workspace</div></mod.ProtectedWorkspace>
        </mod.AuthProvider>
        <LocationSpy />
      </MemoryRouter>,
    )
    return { mod, fetchMock }
  }

  it('explains a session that expires during background refresh instead of silently gating', async () => {
    const { fetchMock } = await renderWorkspace(() => Promise.resolve(authenticatedResponse()))

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(screen.getByText('Protected workspace')).toBeInTheDocument()

    fetchMock.mockResolvedValueOnce(sessionResponse({ authenticated: false }, 401))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000)
    })

    expect(screen.getByText('Your session expired.')).toBeInTheDocument()
    expect(screen.queryByText('Protected workspace')).not.toBeInTheDocument()
    expect(screen.queryByText('Sign in to your Ottimo workspace.')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /sign in to resume/i })).toHaveAttribute('href', '/signin?expired=1')
  })

  it('stores the current page as the return-to when signing in from the expired gate', async () => {
    const { fetchMock } = await renderWorkspace(() => Promise.resolve(authenticatedResponse()))

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    fetchMock.mockResolvedValueOnce(sessionResponse({ authenticated: false }, 401))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000)
    })
    expect(screen.getByText('Your session expired.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('link', { name: /sign in to resume/i }))
    expect(localStorage.getItem(RETURN_TO_KEY)).toContain('/app/dashboard')
  })

  it('shows the generic gate when there never was a session', async () => {
    await renderWorkspace(() => Promise.resolve(sessionResponse({ authenticated: false }, 401)))

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(screen.getByText('Sign in to your Ottimo workspace.')).toBeInTheDocument()
    expect(screen.queryByText('Your session expired.')).not.toBeInTheDocument()
  })

  it('shows the generic gate after a deliberate sign-out, not the expired one', async () => {
    vi.stubEnv('VITE_AUTH_REQUIRED', 'true')
    vi.resetModules()
    const mod = await import('./AuthBoundary')
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(authenticatedResponse())
      .mockResolvedValueOnce(sessionResponse({ authenticated: false }, 401))
      .mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }))

    function SignOut() {
      const { signOut } = mod.useAuth()
      return <button type="button" onClick={() => void signOut()}>Sign out</button>
    }

    render(
      <MemoryRouter initialEntries={['/app/dashboard']}>
        <mod.AuthProvider>
          <SignOut />
          <mod.ProtectedWorkspace><div>Protected workspace</div></mod.ProtectedWorkspace>
        </mod.AuthProvider>
      </MemoryRouter>,
    )

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(screen.getByText('Protected workspace')).toBeInTheDocument()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000)
    })
    expect(screen.getByText('Your session expired.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(fetchMock).toHaveBeenCalledWith('/.netlify/functions/auth-signout', expect.objectContaining({ method: 'POST' }))
    expect(screen.getByText('Sign in to your Ottimo workspace.')).toBeInTheDocument()
    expect(screen.queryByText('Your session expired.')).not.toBeInTheDocument()
  })

  it('returns to the stored page after re-authentication instead of the dashboard', async () => {
    localStorage.setItem(RETURN_TO_KEY, JSON.stringify({
      path: '/app/audits/new/run?url=https%3A%2F%2Fexample.com',
      savedAt: Date.now(),
    }))
    await renderWorkspace(() => Promise.resolve(authenticatedResponse()))

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(screen.getByTestId('location')).toHaveTextContent('/app/audits/new/run?url=https%3A%2F%2Fexample.com')
    expect(localStorage.getItem(RETURN_TO_KEY)).toBeNull()
  })
})
