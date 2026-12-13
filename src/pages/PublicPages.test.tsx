import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from '../App'
import { SESSION_CACHE_KEY } from '../features/auth/AuthBoundary'

describe('Pricing page billing (M5)', () => {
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
    localStorage.clear()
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

  it('shows the real prices and sends visitors to sign up first', () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('fetch must not be called for a visitor'))

    render(<MemoryRouter initialEntries={['/pricing']}><App /></MemoryRouter>)

    expect(screen.getByText('Free')).toBeInTheDocument()
    expect(screen.getByText('£200 one-time')).toBeInTheDocument()
    expect(screen.getByText('£500 per month')).toBeInTheDocument()
    expect(screen.getByText(/The £200 pilot is a one-time service for one website/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /choose audit pilot/i })).toHaveAttribute('href', '/start')
    expect(screen.getByRole('link', { name: /choose ongoing service/i })).toHaveAttribute('href', '/start')
    // No cached session: no billing-status request at all.
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sets the browser tab title to Pricing — Ottimo while keeping the heading', () => {
    render(<MemoryRouter initialEntries={['/pricing']}><App /></MemoryRouter>)

    expect(document.title).toBe('Pricing — Ottimo')
    expect(screen.getByRole('heading', { name: 'Start free. Bring a client site for a human-led audit.' })).toBeInTheDocument()
  })

  it('marks the signed-in workspace’s current plan and starts checkout for another', async () => {
    localStorage.setItem(SESSION_CACHE_KEY, JSON.stringify({ authenticated: true }))
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.includes('/billing-status')) {
        return new Response(JSON.stringify({
          plan: 'free',
          configured: true,
          pilotAvailable: true,
          limits: { auditsPerMonth: null, maxWebsitesPerWorkspace: 1, maxPagesPerAudit: 3 },
          subscription: null,
          auditsUsedThisMonth: 2,
        }), { status: 200 })
      }
      if (url.includes('/billing-checkout')) {
        return new Response(JSON.stringify({ url: 'https://checkout.stripe.com/pay/cs_test' }), { status: 200 })
      }
      return new Response('unexpected request: ' + url, { status: 500 })
    })

    render(<MemoryRouter initialEntries={['/pricing']}><App /></MemoryRouter>)

    await waitFor(() => expect(screen.getAllByText('Current plan')).toHaveLength(1))
    fireEvent.change(screen.getByLabelText('Website URL for the one-time audit pilot'), { target: { value: 'https://example.com' } })
    fireEvent.click(screen.getByRole('button', { name: /choose audit pilot/i }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      '/.netlify/functions/billing-checkout',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ offer: 'pilot', websiteUrl: 'https://example.com' }),
      }),
    ))
    expect(redirectedTo).toBe('https://checkout.stripe.com/pay/cs_test')
  })

  it('says nothing was charged when checkout was cancelled', () => {
    render(<MemoryRouter initialEntries={['/pricing?billing=cancelled']}><App /></MemoryRouter>)
    expect(screen.getByText(/Checkout was cancelled — nothing was charged./)).toBeInTheDocument()
  })
})

describe('Public page document titles', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('sets the browser tab title to How it works — Ottimo while keeping the heading', () => {
    render(<MemoryRouter initialEntries={['/how-it-works']}><App /></MemoryRouter>)

    expect(document.title).toBe('How it works — Ottimo')
    expect(screen.getByRole('heading', { name: "Independent verification for your clients' sites." })).toBeInTheDocument()
  })

  it('renders the local setup page with the pinned backend checkout step', () => {
    render(<MemoryRouter initialEntries={['/local-setup']}><App /></MemoryRouter>)

    expect(document.title).toBe('Run Ottimo locally — Ottimo')
    expect(screen.getByRole('heading', { name: 'Audit your live site from your own machine.' })).toBeInTheDocument()
    expect(screen.getByText(/git checkout \$\(cat \.\.\/\.\.\/ottimo\/api-rev\.txt\)/)).toBeInTheDocument()
  })

  it('redirects legacy services and methodology routes to how it works', () => {
    render(<MemoryRouter initialEntries={['/services']}><App /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: "Independent verification for your clients' sites." })).toBeInTheDocument()
  })
})
