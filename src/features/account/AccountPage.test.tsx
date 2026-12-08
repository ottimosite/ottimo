import { describe, expect, it, vi, afterEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AccountPage } from './AccountPage'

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

describe('account page', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows the signed-in account details', async () => {
    mockFetch(url => {
      if (url.includes('/.netlify/functions/account-get')) return jsonResponse({ account })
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
