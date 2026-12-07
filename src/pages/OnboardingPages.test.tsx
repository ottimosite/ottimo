import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthErrorPage } from './OnboardingPages'

function renderErrorPage(code: string) {
  return render(
    <MemoryRouter initialEntries={[`/auth/error?code=${code}`]}>
      <AuthErrorPage />
    </MemoryRouter>,
  )
}

describe('AuthErrorPage', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('explains an expired link and offers a new one', () => {
    renderErrorPage('expired')
    expect(screen.getByRole('heading', { name: /That sign-in link has expired/i })).toBeInTheDocument()
    expect(screen.getByText(/last one hour/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/Email address/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Send a new sign-in link/i })).toBeInTheDocument()
  })

  it('keeps the generic copy for an invalid link', () => {
    renderErrorPage('invalid-or-expired')
    expect(screen.getByRole('heading', { name: /That verification link could not be completed/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Send a new sign-in link/i })).toBeInTheDocument()
  })

  it('sends a new link to the entered address and confirms it', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ accepted: true }), { status: 202 }))
    renderErrorPage('expired')

    fireEvent.change(screen.getByLabelText(/Email address/i), { target: { value: 'Adrian.Badiu@mail.com' } })
    fireEvent.click(screen.getByRole('button', { name: /Send a new sign-in link/i }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      '/.netlify/functions/auth-resend',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ email: 'adrian.badiu@mail.com' }),
      }),
    ))
    await waitFor(() => expect(screen.getByText(/We sent a new sign-in link to/i)).toBeInTheDocument())
    expect(screen.getByText(/adrian.badiu@mail.com/i)).toBeInTheDocument()
  })

  it('refuses an invalid address without contacting the server', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ accepted: true }), { status: 202 }))
    renderErrorPage('expired')

    fireEvent.change(screen.getByLabelText(/Email address/i), { target: { value: 'not-an-email' } })
    fireEvent.click(screen.getByRole('button', { name: /Send a new sign-in link/i }))

    await waitFor(() => expect(screen.getByText(/Enter a valid email address/i)).toBeInTheDocument())
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
