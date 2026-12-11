import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { AuditCommandCentre2 } from './AuditCommandCentre2'
import type { Audit, OptimizationAction } from '../../types/domain'

vi.setConfig({ testTimeout: 15000 })

const audit = {
  id: 'audit-1',
  url: 'https://example.com',
  createdAt: '2026-09-20T10:00:00.000Z',
  durationMs: 1000,
  issues: [
    { id: 'issue-1', status: 'open', evidence: { status: 'measured' } },
    { id: 'issue-2', status: 'open', evidence: { status: 'inferred' } },
  ],
  health: { score: 82, status: 'good' },
  healthModel: { pages: [], categoryCoverage: { performance: 'measured', seo: 'unavailable' } },
  comparison: { newFindings: 1, regressed: 1, resolved: 0, improved: 0, changes: [], previousCreatedAt: '2026-09-19T10:00:00.000Z' },
  verifications: [{ status: 'verified' }, { status: 'failed' }],
} as unknown as Audit

const actions = [
  { id: 'action-1', title: 'Optimise the page', lifecycleStatus: 'planned', status: 'open', severity: 'high', priorityScore: 80, dependencies: [] },
] as unknown as OptimizationAction[]

describe('AuditCommandCentre2', () => {
  it('presents a concise decision cockpit with canonical navigation targets', () => {
    // The full suite runs many heavy jsdom files in parallel; the 15s config
    // prevents a machine-load spike from failing this simple render.
    render(
      <MemoryRouter>
        <AuditCommandCentre2 audit={audit} actions={actions} />
      </MemoryRouter>,
    )

    expect(screen.getByRole('heading', { name: /know what matters/i })).toBeInTheDocument()

    const workflow = screen.getByRole('navigation', { name: /Audit (stages|workflow)/i })
    expect(within(workflow).getByRole('link', { name: /1 Understand/i })).toHaveAttribute('href', '#evidence-explorer')
    expect(within(workflow).getByRole('link', { name: /2 Decide/i })).toHaveAttribute('href', '#audit-action-queue')
    expect(within(workflow).getByRole('link', { name: /3 Act/i })).toHaveAttribute('href', '#audit-action-queue')
    expect(within(workflow).getByRole('link', { name: /4 Verify/i })).toHaveAttribute('href', '#audit-changes')
    expect(within(workflow).getByRole('link', { name: /5 Compare/i })).toHaveAttribute('href', '#audit-changes')

    expect(screen.getByRole('link', { name: /Inspect evidence/i })).toHaveAttribute('href', '#evidence-explorer')
    expect(screen.getByRole('link', { name: /Review actions/i })).toHaveAttribute('href', '#audit-action-queue')
    expect(screen.getByRole('link', { name: /Check verification/i })).toHaveAttribute('href', '#audit-changes')
    const summary = screen.getByLabelText('Audit decision summary')
    expect(within(summary).getByRole('link', { name: /Evidence/i })).toHaveAttribute('href', '#evidence-explorer')
    expect(within(summary).getByRole('link', { name: /Change/i })).toHaveAttribute('href', '#audit-changes')
    expect(within(summary).getByText('1 finding')).toBeInTheDocument()
    expect(within(summary).getByText('with evidence attached')).toBeInTheDocument()
    expect(within(summary).getByText('1 of 2')).toBeInTheDocument()
    expect(within(summary).getByText('1 priority action')).toBeInTheDocument()
    expect(within(summary).getByText('ranked by priority score')).toBeInTheDocument()
    expect(within(summary).getByText('1 of 1 ready')).toBeInTheDocument()
    expect(within(summary).getByText('0 blocked · 0 in progress')).toBeInTheDocument()
    expect(within(summary).getByText('New or regressed')).toBeInTheDocument()
  })

  it('renders Verify and Compare as plain text when there is no comparison to link to', () => {
    const noComparison = { ...audit, comparison: undefined } as unknown as Audit
    render(
      <MemoryRouter>
        <AuditCommandCentre2 audit={noComparison} actions={actions} />
      </MemoryRouter>,
    )

    const workflow = screen.getByRole('navigation', { name: /Audit (stages|workflow)/i })
    expect(within(workflow).queryByRole('link', { name: /4 Verify/i })).not.toBeInTheDocument()
    expect(within(workflow).queryByRole('link', { name: /5 Compare/i })).not.toBeInTheDocument()
    expect(within(workflow).getByText('Verify')).toBeInTheDocument()
    expect(within(workflow).getByText('Compare')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Check verification/i })).not.toBeInTheDocument()
    const summary = screen.getByLabelText('Audit decision summary')
    expect(within(summary).queryByRole('link', { name: /Change/i })).not.toBeInTheDocument()
    expect(within(summary).getByText('No previous audit to compare with')).toBeInTheDocument()
  })
})
