import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AIDecisionPanel } from './AIDecisionPanel'
import type { Audit } from '@ottimo/contracts'

const audit: Audit = {
  id: 'audit-ai', websiteId: 'site-ai', url: 'https://example.com', createdAt: '2026-09-20T00:00:00Z',
  durationMs: 100, scores: [], issues: [{
    id: 'issue-ai', category: 'performance', severity: 'high', title: 'Slow LCP',
    summary: 'Observed LCP is above target.', impact: 'The page may feel slower.', solution: 'Investigate rendering work.',
    effort: 'medium', priority: 80, status: 'open',
    evidence: { status: 'measured', value: 2800, unit: 'ms', source: 'browser', observedAt: '2026-09-20T00:00:00Z' },
  }],
  actions: [],
}

describe('AIDecisionPanel', () => {
  it('keeps evidence-backed output and proposals visibly distinct', async () => {
    const user = userEvent.setup()
    render(<MemoryRouter><AIDecisionPanel audit={audit} /></MemoryRouter>)
    await user.click(screen.getByRole('button', { name: /explain with evidence/i }))
    expect(await screen.findByText(/standard guidance \(not AI-generated\)/i)).toBeInTheDocument()
    expect(screen.getByText('Proposal', { exact: true })).toBeInTheDocument()
    expect(screen.getByText(/evidence reference supplied/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /explain with evidence/i })).toBeInTheDocument()
    expect(screen.getByText(/inspect supplied evidence/i)).toBeInTheDocument()
  })

  it('does not offer guidance when there are no unresolved findings', () => {
    const resolvedAudit = { ...audit, issues: [{ ...audit.issues[0], status: 'resolved' as const }] }
    render(<MemoryRouter><AIDecisionPanel audit={resolvedAudit} /></MemoryRouter>)
    expect(screen.getByText(/no unresolved findings/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /explain with evidence/i })).not.toBeInTheDocument()
  })
})


describe('AIDecisionPanel context', () => {
  it('honours a finding query parameter so hand-offs keep decision context', () => {
    render(<MemoryRouter initialEntries={['/app/audits/audit-ai?finding=issue-ai#ai-decision']}><AIDecisionPanel audit={audit} /></MemoryRouter>)
    expect(screen.getByText('Selected finding:').parentElement!).toHaveTextContent('Slow LCP')
  })
})

describe('AIDecisionPanel live guidance and distinct rows', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('shows the live explanation when ai-explain answers', async () => {
    const user = userEvent.setup()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      analysis: {
        explanation: { kind: 'evidence-backed', text: 'Observed LCP is 2800 ms on the measured page.', evidenceIds: ['finding:audit-ai:issue-ai'] },
        nextStep: { kind: 'proposal', text: 'Reduce render-blocking work, then re-audit.', evidenceIds: [] },
      },
    }), { status: 200 })))
    render(<MemoryRouter><AIDecisionPanel audit={audit} /></MemoryRouter>)
    await user.click(screen.getByRole('button', { name: /explain with evidence/i }))
    expect(await screen.findByText(/Observed LCP is 2800 ms on the measured page/)).toBeInTheDocument()
    expect(screen.getByText(/evidence-backed AI explanation/i)).toBeInTheDocument()
  })

  it('keeps the previous canned guidance when no key is configured (503)', async () => {
    const user = userEvent.setup()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { code: 'AI_NOT_CONFIGURED' } }), { status: 503 })))
    render(<MemoryRouter><AIDecisionPanel audit={audit} /></MemoryRouter>)
    await user.click(screen.getByRole('button', { name: /explain with evidence/i }))
    expect(await screen.findByText(/based on evidence supplied by Ottimo/i)).toBeInTheDocument()
    expect(screen.getByText(/Live AI guidance is unavailable/i)).toBeInTheDocument()
  })

  it('distinguishes identical finding titles in the dropdown by affected resource', () => {
    const duplicates: Audit = {
      ...audit,
      issues: [
        { ...audit.issues[0], id: 'img-1', title: 'Images are missing alternative text', affectedResources: ['https://example.com/hero.jpg'] },
        { ...audit.issues[0], id: 'img-2', title: 'Images are missing alternative text', affectedResources: ['https://example.com/team.jpg', 'https://example.com/office.jpg'] },
      ],
    }
    render(<MemoryRouter><AIDecisionPanel audit={duplicates} /></MemoryRouter>)
    expect(screen.getByRole('option', { name: 'Images are missing alternative text — https://example.com/hero.jpg' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Images are missing alternative text — https://example.com/team.jpg +1 more' })).toBeInTheDocument()
  })

  it('keeps dropdown rows distinct when title and detail are identical', () => {
    const duplicates: Audit = {
      ...audit,
      issues: [
        { ...audit.issues[0], id: 'dup-1', title: 'Missing meta description', affectedResources: [] },
        { ...audit.issues[0], id: 'dup-2', title: 'Missing meta description', affectedResources: [] },
        { ...audit.issues[0], id: 'dup-3', title: 'Missing meta description', affectedResources: [] },
      ],
    }
    render(<MemoryRouter><AIDecisionPanel audit={duplicates} /></MemoryRouter>)
    expect(screen.getByRole('option', { name: 'Missing meta description' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Missing meta description (2)' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Missing meta description (3)' })).toBeInTheDocument()
  })
})
