import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ContactPage, PrivacyPage, TermsPage } from './LegalPages'
import { SUPPORT_EMAIL } from '../lib/contact'

describe('legal pages', () => {
  it('states the terms in plain language with a support contact', () => {
    render(<MemoryRouter><TermsPage /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: /the terms for using ottimo/i })).toBeInTheDocument()
    expect(screen.getByText(/an audit is a measurement, not a guarantee/i)).toBeInTheDocument()
    expect(screen.getByText(/last updated: 8 december 2026/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: SUPPORT_EMAIL })).toHaveAttribute('href', `mailto:${SUPPORT_EMAIL}?subject=Question%20about%20the%20terms`)
    expect(screen.getByRole('link', { name: /privacy notice/i })).toHaveAttribute('href', '/privacy')
  })

  it('states what is collected, where it is stored, and how to delete it', () => {
    render(<MemoryRouter><PrivacyPage /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: /what we collect, and why/i })).toBeInTheDocument()
    expect(screen.getByText(/no analytics, no tracking cookies/i)).toBeInTheDocument()
    expect(screen.getByText(/stored with supabase in the eu/i)).toBeInTheDocument()
    expect(screen.getByText(/until you delete your account/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /account page/i })).toHaveAttribute('href', '/app/account')
  })

  it('gives a real support address and self-service pointers', () => {
    render(<MemoryRouter><ContactPage /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: /talk to a person/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: SUPPORT_EMAIL })).toHaveAttribute('href', `mailto:${SUPPORT_EMAIL}`)
    expect(screen.getByRole('link', { name: /account page/i })).toHaveAttribute('href', '/app/account')
    expect(screen.getByRole('link', { name: /terms/i })).toHaveAttribute('href', '/terms')
  })
})
