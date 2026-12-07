import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider, ProtectedWorkspace, requiresAuthentication } from './AuthBoundary'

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
