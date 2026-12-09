import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from '../App'
import { SESSION_CACHE_KEY } from '../features/auth/AuthBoundary'

describe('Plans page billing (M5)', () => {
  let redirectedTo = ''

  beforeEach(() => {
    redirectedTo = ''
    localStorage.clear()
    // Capture the checkout redirect instead of letting jsdom navigate.
    Object.defineProperty(window.location, 'href', {
      configurable: true,
      get: () => redirectedTo,
      set: (value: string) => { redirectedTo = value },
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows the real prices and sends visitors to sign up first', () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('fetch must not be called for a visitor'))

    render(<MemoryRouter initialEntries={['/pricing']}><App /></MemoryRouter>)

    expect(screen.getByText('Free')).toBeInTheDocument()
    expect(screen.getByText('$199 per month')).toBeInTheDocument()
    expect(screen.getByText('$299 per month')).toBeInTheDocument()
    expect(screen.getByText(/Prices in US dollars. If you’re in the UK, you’ll pay the equivalent in pounds./)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /choose improve/i })).toHaveAttribute('href', '/#start')
    expect(screen.getByRole('link', { name: /choose partner/i })).toHaveAttribute('href', '/#start')
    // No cached session: no billing-status request at all.
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('marks the signed-in workspace’s current plan and starts checkout for another', async () => {
    localStorage.setItem(SESSION_CACHE_KEY, JSON.stringify({ authenticated: true }))
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.includes('/billing-status')) {
        return new Response(JSON.stringify({
          plan: 'free',
          configured: true,
          limits: { auditsPerMonth: 10, maxWebsitesPerWorkspace: 1, maxPagesPerAudit: 10 },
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
    fireEvent.click(screen.getByRole('button', { name: /choose improve/i }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      '/.netlify/functions/billing-checkout',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ plan: 'improve' }),
      }),
    ))
    expect(redirectedTo).toBe('https://checkout.stripe.com/pay/cs_test')
  })

  it('says nothing was charged when checkout was cancelled', () => {
    render(<MemoryRouter initialEntries={['/pricing?billing=cancelled']}><App /></MemoryRouter>)
    expect(screen.getByText(/Checkout was cancelled — nothing was charged./)).toBeInTheDocument()
  })
})
