import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuditOnboarding } from './AuditOnboarding'

function renderOnboarding(url = '') {
  return render(<MemoryRouter initialEntries={[url ? `/app/audits/new?url=${encodeURIComponent(url)}` : '/app/audits/new']}><AuditOnboarding /></MemoryRouter>)
}

describe('AuditOnboarding', () => {
  it('starts with a focused URL-first experience', () => {
    renderOnboarding()
    expect(screen.getByRole('heading', { name: 'Start with your website.' })).toBeInTheDocument()
    expect(screen.getByLabelText('Website URL')).toHaveFocus()
    expect(screen.getByRole('button', { name: /Continue to audit/ })).toBeInTheDocument()
  })

  it('shows only live audit domains as selectable focus areas', () => {
    renderOnboarding()
    fireEvent.click(screen.getByRole('button', { name: 'Advanced options' }))

    expect(screen.getByRole('button', { name: /Full live audit/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /User experience/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /AI readiness/ })).not.toBeInTheDocument()
    expect(screen.getByText(/Live audits currently measure performance, search visibility, accessibility and technical quality/)).toBeInTheDocument()
  })

  it('previews a website supplied by the onboarding link', () => {
    renderOnboarding('https://example.com')
    expect(screen.getByRole('heading', { name: 'Review this website.' })).toBeInTheDocument()
    expect(screen.getByLabelText('Website URL')).toHaveValue('https://example.com')
    expect(screen.getByText('Already in your workspace')).toBeInTheDocument()
    expect(screen.getByText('This website is already in your workspace.')).toBeInTheDocument()
  })

  it('rejects invalid URLs before starting the audit', () => {
    renderOnboarding()
    fireEvent.change(screen.getByLabelText('Website URL'), { target: { value: 'not a url' } })
    fireEvent.click(screen.getByRole('button', { name: /Continue to audit/ }))
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid website address')
  })

  it('normalises a domain and lets the user choose priorities', () => {
    renderOnboarding('example.com')
    fireEvent.click(screen.getByRole('button', { name: 'Advanced options' }))
    const speed = screen.getByRole('button', { name: /Website speed/ })
    expect(speed).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(speed)
    expect(speed).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('1 focus area')).toBeInTheDocument()
  })
})
