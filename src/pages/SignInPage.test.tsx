import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { SignInPage } from './SignInPage'
import { RETURN_TO_KEY } from '../features/auth/return-to'

describe('sign-in page', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('tells an expired session to sign in to resume', () => {
    render(<MemoryRouter initialEntries={['/signin?expired=1']}><SignInPage /></MemoryRouter>)
    expect(screen.getByRole('status')).toHaveTextContent(/your session expired — sign in to resume/i)
  })

  it('clears a stale return-to on a fresh sign-in', () => {
    localStorage.setItem(RETURN_TO_KEY, JSON.stringify({ path: '/app/audits/new/run?url=https%3A%2F%2Fexample.com', savedAt: Date.now() }))
    render(<MemoryRouter initialEntries={['/signin']}><SignInPage /></MemoryRouter>)
    expect(localStorage.getItem(RETURN_TO_KEY)).toBeNull()
  })

  it('keeps the return-to when arriving with the expired flag', () => {
    localStorage.setItem(RETURN_TO_KEY, JSON.stringify({ path: '/app/audits/new/run?url=https%3A%2F%2Fexample.com', savedAt: Date.now() }))
    render(<MemoryRouter initialEntries={['/signin?expired=1']}><SignInPage /></MemoryRouter>)
    expect(localStorage.getItem(RETURN_TO_KEY)).not.toBeNull()
  })

  it('sends a sign-in email via auth-start and shows the check-your-email state', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ accepted: true }) })
    vi.stubGlobal('fetch', fetchMock)

    render(<MemoryRouter initialEntries={['/signin']}><SignInPage /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: 'adrian@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: /email me a sign-in link/i }))

    await waitFor(() => expect(screen.getByRole('heading', { name: /your sign-in link is on its way/i })).toBeInTheDocument())
    expect(fetchMock).toHaveBeenCalledWith('/.netlify/functions/auth-start', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ email: 'adrian@example.com' }),
    }))
    expect(screen.getByText('adrian@example.com')).toBeInTheDocument()
  })

  it('rejects an invalid email without calling auth-start', () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    render(<MemoryRouter initialEntries={['/signin']}><SignInPage /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: 'not-an-email' } })
    fireEvent.click(screen.getByRole('button', { name: /email me a sign-in link/i }))

    expect(screen.getByRole('alert')).toHaveTextContent(/valid email address/i)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('shows the server error when auth-start fails', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, json: async () => ({ error: 'Authentication is not configured.' }) })
    vi.stubGlobal('fetch', fetchMock)

    render(<MemoryRouter initialEntries={['/signin']}><SignInPage /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: 'adrian@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: /email me a sign-in link/i }))

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/authentication is not configured/i))
  })
})
