import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AccountPage } from './AccountPage'

function accountDetails() {
  return {
    userId: 'user-1',
    email: 'user@example.com',
    emailConfirmedAt: '2026-09-24T22:00:00Z',
    createdAt: '2026-09-20T00:00:00Z',
    lastSignInAt: null,
    role: 'client',
    workspace: { id: 'workspace-1', name: 'My Ottimo workspace' },
    websiteCount: 1,
    auditCount: 2,
  }
}

function billingStatus(overrides: Record<string, unknown> = {}) {
  return {
    plan: 'free',
    configured: true,
    limits: { auditsPerMonth: 10, maxWebsitesPerWorkspace: 1, maxPagesPerAudit: 10 },
    subscription: null,
    auditsUsedThisMonth: 2,
    ...overrides,
  }
}

describe('Account page billing section (M5)', () => {
  let redirectedTo = ''
  // jsdom's Location defines href as non-configurable, so the redirect
  // cannot be captured by redefining window.location.href — that throws
  // "Cannot redefine property: href" (Quality Gate #1752). window.location
  // itself is [Replaceable] and configurable on window in jsdom, so
  // redefine that instead: href is backed by redirectedTo, and the other
  // readable URL parts are copied from the real location so other code
  // keeps reading the real URL.
  const realLocation = window.location

  beforeEach(() => {
    redirectedTo = realLocation.href
    const { search, pathname, hash, origin, host, hostname, protocol, port } = realLocation
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        get href() { return redirectedTo },
        set href(value: string) { redirectedTo = value },
        search,
        pathname,
        hash,
        origin,
        host,
        hostname,
        protocol,
        port,
        assign: (url: string) => { redirectedTo = url },
        replace: (url: string) => { redirectedTo = url },
        reload: () => {},
      },
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    Object.defineProperty(window, 'location', { configurable: true, value: realLocation })
  })

  function mockAccountApis(billing: Record<string, unknown>) {
    return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const method = (init as RequestInit | undefined)?.method ?? 'GET'
      if (url.includes('/account-get')) {
        return new Response(JSON.stringify({ account: accountDetails() }), { status: 200 })
      }
      if (url.includes('/billing-status')) {
        return new Response(JSON.stringify(billing), { status: 200 })
      }
      if (url.includes('/billing-portal') && method === 'POST') {
        return new Response(JSON.stringify({ url: 'https://billing.stripe.com/session/portal_test' }), { status: 200 })
      }
      if (url.includes('/billing-cancel') && method === 'POST') {
        return new Response(JSON.stringify({
          cancelAtPeriodEnd: true,
          currentPeriodEnd: '2026-09-21T14:13:20.000Z',
          plan: 'partner',
        }), { status: 200 })
      }
      return new Response('unexpected request: ' + url, { status: 500 })
    })
  }

  function renderAccount() {
    render(<MemoryRouter><AccountPage /></MemoryRouter>)
  }

  it('shows the free plan and links to pricing', async () => {
    mockAccountApis(billingStatus())
    renderAccount()

    await waitFor(() => expect(screen.getByText('Explore (free)')).toBeInTheDocument())
    expect(screen.getByText('2 of 10 used')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /see plans/i })).toHaveAttribute('href', '/pricing')
    expect(screen.queryByRole('button', { name: /manage billing/i })).not.toBeInTheDocument()
  })

  it('shows the paid plan, renewal date and Manage billing', async () => {
    const fetchMock = mockAccountApis(billingStatus({
      plan: 'partner',
      limits: { auditsPerMonth: 10, maxWebsitesPerWorkspace: 3, maxPagesPerAudit: 10 },
      subscription: { status: 'active', currentPeriodEnd: '2026-09-21T14:13:20.000Z', cancelAtPeriodEnd: false },
    }))
    renderAccount()

    await waitFor(() => expect(screen.getByText('Partner — $299 per month')).toBeInTheDocument())
    expect(screen.getByText('Up to 3 websites')).toBeInTheDocument()
    expect(screen.getByText('Renews on 21/09/2026')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /manage billing/i }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      '/.netlify/functions/billing-portal',
      expect.objectContaining({ method: 'POST' }),
    ))
    expect(redirectedTo).toBe('https://billing.stripe.com/session/portal_test')
  })

  it('cancels at period end after a confirm step', async () => {
    mockAccountApis(billingStatus({
      plan: 'partner',
      limits: { auditsPerMonth: 10, maxWebsitesPerWorkspace: 3, maxPagesPerAudit: 10 },
      subscription: { status: 'active', currentPeriodEnd: '2026-09-21T14:13:20.000Z', cancelAtPeriodEnd: false },
    }))
    renderAccount()

    await waitFor(() => expect(screen.getByRole('button', { name: /cancel subscription/i })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /cancel subscription/i }))
    expect(screen.getByText(/Cancel your subscription?/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /cancel at the end of the period/i }))
    await waitFor(() => expect(screen.getByText(/Your subscription ends on 21\/09\/2026/)).toBeInTheDocument())
  })
})
