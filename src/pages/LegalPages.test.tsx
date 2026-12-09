import { describe, expect, it, vi, afterEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ContactPage, PrivacyPage, TermsPage } from './LegalPages'

afterEach(() => {
  vi.restoreAllMocks()
  window.history.pushState({}, '', '/')
})

describe('legal pages', () => {
  it('states the terms in plain language with a support contact', () => {
    render(<MemoryRouter><TermsPage /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: /the terms for using ottimo/i })).toBeInTheDocument()
    expect(screen.getByText(/an audit is a measurement, not a guarantee/i)).toBeInTheDocument()
    expect(screen.getByText(/last updated: 8 december 2026/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /contact page/i })).toHaveAttribute('href', '/contact')
    expect(screen.getByRole('link', { name: /privacy notice/i })).toHaveAttribute('href', '/privacy')
  })

  it('states what is collected, where it is stored, and how to delete it', () => {
    render(<MemoryRouter><PrivacyPage /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: /what we collect, and why/i })).toBeInTheDocument()
    expect(screen.getByText(/no analytics, no tracking cookies/i)).toBeInTheDocument()
    expect(screen.getByText(/stored with supabase in the eu/i)).toBeInTheDocument()
    expect(screen.getByText(/until you delete your account/i)).toBeInTheDocument()
    expect(screen.getAllByText(/contact messages/i)).toHaveLength(2)
    expect(screen.getByRole('link', { name: /account page/i })).toHaveAttribute('href', '/app/account')
  })

  it('gives a working contact form and self-service pointers, with no published email address', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ accepted: true }), { status: 200 }),
    )
    const { container } = render(<MemoryRouter><ContactPage /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: /get help/i })).toBeInTheDocument()
    expect(container.querySelector('a[href^="mailto:"]')).toBeNull()
    expect(screen.queryByText(/@/)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /account page/i })).toHaveAttribute('href', '/app/account')
    expect(screen.getByRole('link', { name: /terms/i })).toHaveAttribute('href', '/terms')

    fireEvent.change(screen.getByLabelText(/your email address/i), { target: { value: 'ada@example.com' } })
    fireEvent.change(screen.getByLabelText(/what happened/i), { target: { value: 'The audit failed on my shop.' } })
    fireEvent.click(screen.getByRole('button', { name: /send message/i }))

    await waitFor(() => expect(screen.getByText(/thanks — your message is with us/i)).toBeInTheDocument())
    expect(fetchMock).toHaveBeenCalledWith(
      '/.netlify/functions/contact-message',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ name: '', email: 'ada@example.com', message: 'The audit failed on my shop.', company: '' }),
      }),
    )
  })

  it('shows the server error when the message cannot be sent', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ error: 'Enter a valid email address.' }), { status: 400 }),
    )
    render(<MemoryRouter><ContactPage /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText(/your email address/i), { target: { value: 'not-an-email' } })
    fireEvent.change(screen.getByLabelText(/what happened/i), { target: { value: 'The audit failed on my shop.' } })
    fireEvent.click(screen.getByRole('button', { name: /send message/i }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/enter a valid email address/i))
  })

  it('shows the thanks state after a plain-form submission redirects back', () => {
    window.history.pushState({}, '', '/contact?sent=1')
    render(<MemoryRouter><ContactPage /></MemoryRouter>)
    expect(screen.getByText(/thanks — your message is with us/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /send message/i })).not.toBeInTheDocument()
  })
})
