import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthConfirmPage, AuthErrorPage } from './OnboardingPages'

function renderConfirmPage(entry: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/auth/confirm" element={<AuthConfirmPage />} />
        <Route path="/auth/error" element={<div>Error page</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

function renderErrorPage(code: string) {
  return render(
    <MemoryRouter initialEntries={[`/auth/error?code=${code}`]}>
      <AuthErrorPage />
    </MemoryRouter>,
  )
}

describe('AuthConfirmPage', () => {
  it('renders a plain form post carrying the token hash and type', () => {
    const { container } = renderConfirmPage('/auth/confirm?token_hash=secret-hash&type=signup')

    expect(screen.getByRole('heading', { name: /Confirm sign-in/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Sign me in/i })).toBeInTheDocument()

    const form = container.querySelector('form')
    expect(form?.getAttribute('method')).toBe('post')
    expect(form?.getAttribute('action')).toBe('/.netlify/functions/auth-verify')
    expect((container.querySelector('input[name="token_hash"]') as HTMLInputElement | null)?.value).toBe('secret-hash')
    expect((container.querySelector('input[name="type"]') as HTMLInputElement | null)?.value).toBe('signup')
  })

  it('navigates to the error page when the params are missing or invalid', () => {
    for (const entry of [
      '/auth/confirm',
      '/auth/confirm?token_hash=secret-hash',
      '/auth/confirm?token_hash=secret-hash&type=password',
    ]) {
      const { unmount } = renderConfirmPage(entry)
      expect(screen.getByText('Error page')).toBeInTheDocument()
      unmount()
    }
  })
})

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

  it('explains a lifecycle failure after a valid token without blaming the link', () => {
    for (const code of ['lifecycle-error', 'workspace-failed', 'storage-failed']) {
      const { unmount } = renderErrorPage(code)
      expect(screen.getByRole('heading', { name: /Your email was verified, but sign-in could not be finished/i })).toBeInTheDocument()
      expect(screen.getByText(/Your sign-in link was valid/i)).toBeInTheDocument()
      unmount()
    }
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
