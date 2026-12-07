import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Dashboard } from './Dashboard'

const populatedAudit = {
  id: 'audit-1',
  websiteId: 'site-1',
  url: 'https://example.com',
  createdAt: '2026-09-20T10:00:00.000Z',
  score: 95,
  durationMs: 40000,
  scores: [
    { category: 'performance', score: 74 },
    { category: 'accessibility', score: 63 },
    { category: 'seo', score: 100 },
    { category: 'technical', score: 100 },
  ],
  issues: [
    { id: 'issue-1', category: 'accessibility', severity: 'high', title: 'Low contrast text', summary: 'Text does not meet contrast thresholds.', impact: 'Some users cannot read it.', solution: 'Increase contrast.', effort: 'medium', priority: 85, status: 'open' },
  ],
}

const populatedWebsite = { id: 'site-1', name: 'Example site', url: 'https://example.com', createdAt: '2026-09-20T10:00:00.000Z' }

const { repository } = vi.hoisted(() => ({
  repository: {
    audits: () => [] as unknown[],
    websites: () => [] as unknown[],
  },
}))

vi.mock('../../services/local-repository', () => ({ localRepository: repository }))

describe('Dashboard', () => {
  it('shows a genuine empty state when the workspace has no audits', () => {
    repository.audits = () => []
    repository.websites = () => []
    render(<MemoryRouter initialEntries={['/app/dashboard']}><Dashboard /></MemoryRouter>)

    expect(screen.getByRole('heading', { name: /run your first audit to see your website’s health here/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /run your first audit/i })).toHaveAttribute('href', '/app/audits/new')
    expect(document.body.textContent).not.toMatch(/wikipedia/i)
  })

  it('shows the latest real audit instead of demo data', () => {
    repository.audits = () => [populatedAudit] as never[]
    repository.websites = () => [populatedWebsite] as never[]
    render(<MemoryRouter initialEntries={['/app/dashboard']}><Dashboard /></MemoryRouter>)

    expect(screen.getByText('Example site')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /view audit/i })).toHaveAttribute('href', '/app/audits/audit-1')
    expect(screen.getByText('Low contrast text')).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/wikipedia/i)
  })
})
