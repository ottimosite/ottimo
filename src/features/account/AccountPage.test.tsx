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
    limits: { auditsPerMonth: null, maxWebsitesPerWorkspace: 1, maxPagesPerAudit: 3 },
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

    await waitFor(() => expect(screen.getByText('Free (free)')).toBeInTheDocument())
    expect(screen.getByText('2 run · no monthly cap')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /see plans/i })).toHaveAttribute('href', '/pricing')
    expect(screen.queryByRole('button', { name: /manage billing/i })).not.toBeInTheDocument()
  })

  it('shows the paid plan, renewal date and Manage billing', async () => {
    const fetchMock = mockAccountApis(billingStatus({
      plan: 'partner',
      limits: { auditsPerMonth: null, maxWebsitesPerWorkspace: 3, maxPagesPerAudit: 3 },
      subscription: { status: 'active', currentPeriodEnd: '2026-09-21T14:13:20.000Z', cancelAtPeriodEnd: false },
    }))
    renderAccount()

    await waitFor(() => expect(screen.getByText('Ongoing service — £500 per month')).toBeInTheDocument())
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
      limits: { auditsPerMonth: null, maxWebsitesPerWorkspace: 3, maxPagesPerAudit: 3 },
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

describe('Account page details (restored from master)', () => {
  const account = {
    userId: '11111111-1111-4111-8111-111111111111',
    email: 'owner@example.com',
    emailConfirmedAt: '2026-09-23T19:00:00Z',
    createdAt: '2026-09-23T18:00:00Z',
    lastSignInAt: '2026-12-08T20:00:00Z',
    role: 'client',
    workspace: { id: '22222222-2222-4222-8222-222222222222', name: 'Owner workspace' },
    websiteCount: 2,
    auditCount: 3,
  }

  function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  }

  function mockFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>): ReturnType<typeof vi.spyOn> {
    return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      return handler(url, init)
    })
  }

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows the signed-in account details', async () => {
    mockFetch(url => {
      if (url.includes('/.netlify/functions/account-get')) return jsonResponse({ account })
      if (url.includes('/.netlify/functions/billing-status')) return jsonResponse(billingStatus())
      return new Response('not found', { status: 404 })
    })
    render(<MemoryRouter><AccountPage /></MemoryRouter>)

    expect(await screen.findByText('owner@example.com')).toBeInTheDocument()
    expect(screen.getByText('Owner workspace')).toBeInTheDocument()
    expect(screen.getByText('Change your email address')).toBeInTheDocument()
    expect(screen.getByText('Export your data')).toBeInTheDocument()
    expect(screen.getByText('Delete your account')).toBeInTheDocument()
  })

  it('shows a useful error when the account cannot be loaded', async () => {
    mockFetch(() => jsonResponse({ error: 'The account could not be loaded.' }, 502))
    render(<MemoryRouter><AccountPage /></MemoryRouter>)

    expect(await screen.findByRole('alert')).toHaveTextContent('The account could not be loaded.')
  })

  it('sends a confirmation email when the address changes', async () => {
    const calls: string[] = []
    mockFetch((url, init) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`)
      if (url.includes('/.netlify/functions/account-get')) return jsonResponse({ account })
      if (url.includes('/.netlify/functions/billing-status')) return jsonResponse(billingStatus())
      if (url.includes('/.netlify/functions/account-change-email')) {
        return jsonResponse({ email: 'new@example.com', confirmationSent: true })
      }
      return new Response('not found', { status: 404 })
    })
    render(<MemoryRouter><AccountPage /></MemoryRouter>)
    expect(await screen.findByText('owner@example.com')).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText('you@example.com'), { target: { value: 'new@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: /send confirmation email/i }))

    expect(await screen.findByText(/We sent a confirmation email to/)).toBeInTheDocument()
    expect(screen.getByText('new@example.com')).toBeInTheDocument()
    expect(calls.some(call => call.startsWith('POST') && call.includes('account-change-email'))).toBe(true)
  })

  it('deletes the account only after the email address is typed', async () => {
    const calls: string[] = []
    mockFetch((url, init) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`)
      if (url.includes('/.netlify/functions/account-get')) return jsonResponse({ account })
      if (url.includes('/.netlify/functions/billing-status')) return jsonResponse(billingStatus())
      if (url.includes('/.netlify/functions/account-delete')) return jsonResponse({ deleted: true })
      return new Response('not found', { status: 404 })
    })
    render(<MemoryRouter><AccountPage /></MemoryRouter>)
    expect(await screen.findByText('owner@example.com')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /delete my account/i }))
    const confirmButton = screen.getByRole('button', { name: /permanently delete my account/i })
    expect(confirmButton).toBeDisabled()

    fireEvent.change(screen.getByPlaceholderText('owner@example.com'), { target: { value: 'owner@example.com' } })
    expect(confirmButton).not.toBeDisabled()
    fireEvent.click(confirmButton)

    expect(await screen.findByRole('heading', { name: /your account was deleted/i })).toBeInTheDocument()
    expect(calls.some(call => call.startsWith('POST') && call.includes('account-delete'))).toBe(true)
  })
})
