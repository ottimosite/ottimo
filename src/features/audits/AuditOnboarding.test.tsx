import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuditOnboarding } from './AuditOnboarding'

function mockListAudits(
  websites: Array<{ id: string; name: string; url: string; createdAt: string }> = [],
  audits: unknown[] = [],
) {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(JSON.stringify({ audits, websites }), { status: 200 }),
  )
}

function renderOnboarding(url = '') {
  return render(<MemoryRouter initialEntries={[url ? `/app/audits/new?url=${encodeURIComponent(url)}` : '/app/audits/new']}><AuditOnboarding /></MemoryRouter>)
}

describe('AuditOnboarding', () => {
  beforeEach(() => {
    mockListAudits()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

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
    expect(screen.getByRole('button', { name: /AI readiness/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /User experience/ })).not.toBeInTheDocument()
    expect(screen.getByText(/Live audits currently measure performance, search visibility, accessibility, AI readiness and technical quality/)).toBeInTheDocument()
  })

  it('previews a website supplied by the onboarding link', () => {
    renderOnboarding('https://example.com')
    expect(screen.getByRole('heading', { name: 'Review this website.' })).toBeInTheDocument()
    expect(screen.getByLabelText('Website URL')).toHaveValue('https://example.com')
    // A bare URL is not claimed to be in the workspace: the record is
    // created automatically when the audit runs.
    expect(screen.queryByText('Already in your workspace')).not.toBeInTheDocument()
    expect(screen.getByText('A website record will be created automatically when you run the audit.')).toBeInTheDocument()
  })

  it('prefills a website from the workspace when linked by id', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      new Response(JSON.stringify({
        audits: [],
        websites: [{ id: 'site-1', name: 'Example', url: 'https://example.com', createdAt: '2026-09-20T00:00:00Z' }],
      }), { status: 200 }),
    )
    render(<MemoryRouter initialEntries={['/app/audits/new?website=site-1']}><AuditOnboarding /></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: 'Check this website again.' })).toBeInTheDocument()
    expect(await screen.findByDisplayValue('https://example.com')).toBeInTheDocument()
    expect(screen.getByText('Saved website')).toBeInTheDocument()
    expect(screen.getByText('The result will be added to this website’s history.')).toBeInTheDocument()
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
