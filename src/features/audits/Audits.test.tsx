import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { AUDIT_POLL_TIMEOUT_MS, NewAudit } from './Audits'
import { AuthenticationRequiredError } from '../../services/server-audit'
import { RETURN_TO_KEY } from '../auth/return-to'

const providerMocks = vi.hoisted(() => ({
  listAudits: vi.fn(),
  startAudit: vi.fn(),
  startAuditForUrl: vi.fn(),
  getAuditStatus: vi.fn(),
  getAudit: vi.fn(),
}))

vi.mock('../../services/server-audit', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/server-audit')>()
  return {
    ...actual,
    ServerAuditProvider: class {
      listAudits = providerMocks.listAudits
      startAudit = providerMocks.startAudit
      startAuditForUrl = providerMocks.startAuditForUrl
      getAuditStatus = providerMocks.getAuditStatus
      getAudit = providerMocks.getAudit
    },
  }
})

function LocationSpy() {
  const location = useLocation()
  return <div data-testid="location">{location.pathname}{location.search}</div>
}

const website = { id: 'website-1', name: 'Example', url: 'https://example.com', createdAt: '2026-09-20T00:00:00Z' }

function renderRunPage() {
  return render(
    <MemoryRouter initialEntries={['/app/audits/new/run?url=https%3A%2F%2Fexample.com']}>
      <NewAudit />
    </MemoryRouter>,
  )
}

describe('NewAudit', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    providerMocks.listAudits.mockResolvedValue({ audits: [], websites: [website] })
    providerMocks.startAudit.mockResolvedValue({ jobId: 'job-1', state: 'audit_queued', websiteId: 'website-1' })
    providerMocks.startAuditForUrl.mockResolvedValue({ jobId: 'job-1', state: 'audit_queued', websiteId: 'website-1' })
    providerMocks.getAuditStatus.mockResolvedValue({
      id: 'job-1', websiteId: 'website-1', state: 'audit_queued',
      createdAt: '2026-12-07T21:00:00Z', updatedAt: '2026-12-07T21:00:00Z',
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
    localStorage.clear()
  })

  it('keeps polling the job status while the audit runs', async () => {
    renderRunPage()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000)
    })
    expect(providerMocks.startAudit).toHaveBeenCalledTimes(1)
    expect(providerMocks.getAuditStatus.mock.calls.length).toBeGreaterThanOrEqual(3)
    expect(screen.getByText('Your report is being built.')).toBeInTheDocument()
  })

  it('shows live progress from the status poll while the audit runs', async () => {
    providerMocks.getAuditStatus.mockResolvedValue({
      id: 'job-1', websiteId: 'website-1', state: 'audit_running',
      createdAt: '2026-12-07T21:00:00Z', updatedAt: '2026-12-07T21:00:00Z',
      progress: { pagesMeasured: 3, pagesTotal: 10, currentStep: 'measuring' },
    })
    renderRunPage()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000)
    })
    expect(screen.getByText('Measuring pages')).toBeInTheDocument()
    expect(screen.getByText('3 of 10 pages measured')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Audit progress' })).toHaveAttribute('aria-valuenow', '30')
  })

  it('shows pages measured so far, with no bar, before the total is known', async () => {
    providerMocks.getAuditStatus.mockResolvedValue({
      id: 'job-1', websiteId: 'website-1', state: 'audit_running',
      createdAt: '2026-12-07T21:00:00Z', updatedAt: '2026-12-07T21:00:00Z',
      progress: { pagesMeasured: 1, currentStep: 'discovering' },
    })
    renderRunPage()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000)
    })
    expect(screen.getByText('Discovering pages')).toBeInTheDocument()
    expect(screen.getByText('1 page measured so far')).toBeInTheDocument()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })

  it('surfaces a stalled job instead of polling forever', async () => {
    renderRunPage()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUDIT_POLL_TIMEOUT_MS + 5_000)
    })
    expect(screen.getByText(/taking longer than expected/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument()
  })

  it('routes to sign-in with the run page stored when the session dies mid-poll', async () => {
    providerMocks.getAuditStatus.mockRejectedValueOnce(new AuthenticationRequiredError())
    render(
      <MemoryRouter initialEntries={['/app/audits/new/run?url=https%3A%2F%2Fexample.com']}>
        <NewAudit />
        <LocationSpy />
      </MemoryRouter>,
    )
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100)
    })
    // A dead session is not an audit failure: no failure screen, no retry.
    expect(screen.getByTestId('location')).toHaveTextContent('/signin?expired=1')
    expect(screen.queryByText('We could not complete the audit.')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument()
    expect(localStorage.getItem(RETURN_TO_KEY)).toContain('/app/audits/new/run?url=https%3A%2F%2Fexample.com')
  })

  it('routes to sign-in when the session is already dead before the audit starts', async () => {
    providerMocks.listAudits.mockRejectedValueOnce(new AuthenticationRequiredError())
    render(
      <MemoryRouter initialEntries={['/app/audits/new/run?url=https%3A%2F%2Fexample.com']}>
        <NewAudit />
        <LocationSpy />
      </MemoryRouter>,
    )
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100)
    })
    expect(screen.getByTestId('location')).toHaveTextContent('/signin?expired=1')
    expect(screen.queryByText('We could not complete the audit.')).not.toBeInTheDocument()
  })
})
