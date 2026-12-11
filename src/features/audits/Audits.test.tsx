import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StrictMode } from 'react'
import { act, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { AUDIT_POLL_TIMEOUT_MS, ActiveAuditJobs, AuditList, NewAudit } from './Audits'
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

describe('ActiveAuditJobs', () => {
  const websites = [website]

  it('shows a running job with website, state, started-at, progress and a link back to the run page', () => {
    render(
      <MemoryRouter>
        <ActiveAuditJobs
          jobs={[{
            id: 'job-1', websiteId: 'website-1', state: 'audit_running',
            createdAt: '2026-12-07T21:00:00Z', updatedAt: new Date().toISOString(),
            progress: { pagesMeasured: 3, pagesTotal: 10, currentStep: 'measuring' },
          }]}
          websites={websites}
        />
      </MemoryRouter>,
    )
    expect(screen.getByText('Example')).toBeInTheDocument()
    expect(screen.getByText(/Running · started 7 Dec 2026/)).toBeInTheDocument()
    expect(screen.getByText(/Measuring pages — 3 of 10 pages measured/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /View run/ })).toHaveAttribute('href', '/app/audits/new?website=website-1')
  })

  it('marks a running job with no progress for over an hour as looking stuck', () => {
    render(
      <MemoryRouter>
        <ActiveAuditJobs
          jobs={[{
            id: 'job-1', websiteId: 'website-1', state: 'audit_running',
            createdAt: '2026-12-07T21:00:00Z', updatedAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
            progress: { pagesMeasured: 8, pagesTotal: 10, currentStep: 'measuring' },
          }]}
          websites={websites}
        />
      </MemoryRouter>,
    )
    expect(screen.getByText('Example')).toBeInTheDocument()
    expect(screen.getByText(/Looks stuck · started 7 Dec 2026/)).toBeInTheDocument()
    expect(screen.getByText(/Measuring pages — 8 of 10 pages measured/)).toBeInTheDocument()
    expect(screen.getByText(/No progress for over an hour/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Run the audit again/ })).toHaveAttribute('href', '/app/audits/new?website=website-1')
  })

  it('shows a failed job with its error and a retry link', () => {
    render(
      <MemoryRouter>
        <ActiveAuditJobs
          jobs={[{
            id: 'job-2', websiteId: 'website-1', state: 'audit_failed_retryable',
            createdAt: '2026-12-07T21:00:00Z', updatedAt: '2026-12-07T21:00:00Z',
            error: { code: 'AUDIT_EXECUTION_FAILED', message: 'The audit could not be completed.', retryable: true },
          }]}
          websites={websites}
        />
      </MemoryRouter>,
    )
    expect(screen.getByText(/Failed · started 7 Dec 2026/)).toBeInTheDocument()
    expect(screen.getByText(/The audit could not be completed\./)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Retry/ })).toHaveAttribute('href', '/app/audits/new?website=website-1')
  })

  it('renders nothing when no job is open', () => {
    const { container } = render(
      <MemoryRouter>
        <ActiveAuditJobs jobs={[]} websites={websites} />
      </MemoryRouter>,
    )
    expect(container).toBeEmptyDOMElement()
  })
})

describe('AuditList', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    providerMocks.listAudits.mockResolvedValue({ audits: [], websites: [website], activeJobs: [] })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  function renderList() {
    return render(
      <MemoryRouter initialEntries={['/app/audits']}>
        <AuditList />
      </MemoryRouter>,
    )
  }

  it('shows a running audit instead of the empty state, with a link back to the run page', async () => {
    providerMocks.listAudits.mockResolvedValue({
      audits: [],
      websites: [website],
      activeJobs: [{
        id: 'job-1', websiteId: 'website-1', state: 'audit_running',
        createdAt: '2026-12-07T21:00:00Z', updatedAt: new Date().toISOString(),
        progress: { pagesMeasured: 1, currentStep: 'discovering' },
      }],
    })
    renderList()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100)
    })
    expect(screen.getByText('Example')).toBeInTheDocument()
    expect(screen.getByText(/Running · started 7 Dec 2026/)).toBeInTheDocument()
    expect(screen.getByText(/Discovering pages — 1 page measured so far/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /View run/ })).toHaveAttribute('href', '/app/audits/new?website=website-1')
    expect(screen.queryByText(/No released audits are available yet/)).not.toBeInTheDocument()
  })

  it('keeps a failed audit discoverable after the fact', async () => {
    providerMocks.listAudits.mockResolvedValue({
      audits: [],
      websites: [website],
      activeJobs: [{
        id: 'job-2', websiteId: 'website-1', state: 'audit_failed_retryable',
        createdAt: '2026-12-07T21:00:00Z', updatedAt: '2026-12-07T21:00:00Z',
        error: { code: 'AUDIT_EXECUTION_FAILED', message: 'The audit could not be completed.', retryable: true },
      }],
    })
    renderList()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100)
    })
    expect(screen.getByText(/Failed · started 7 Dec 2026/)).toBeInTheDocument()
    expect(screen.getByText(/The audit could not be completed\./)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Retry/ })).toBeInTheDocument()
  })

  it('refreshes live progress while a job is in flight and stops when it resolves', async () => {
    providerMocks.listAudits
      .mockResolvedValueOnce({
        audits: [],
        websites: [website],
        activeJobs: [{
          id: 'job-1', websiteId: 'website-1', state: 'audit_running',
          createdAt: '2026-12-07T21:00:00Z', updatedAt: new Date().toISOString(),
          progress: { pagesMeasured: 1, pagesTotal: 10, currentStep: 'measuring' },
        }],
      })
      .mockResolvedValueOnce({
        audits: [],
        websites: [website],
        activeJobs: [{
          id: 'job-1', websiteId: 'website-1', state: 'audit_running',
          createdAt: '2026-12-07T21:00:00Z', updatedAt: new Date().toISOString(),
          progress: { pagesMeasured: 5, pagesTotal: 10, currentStep: 'measuring' },
        }],
      })
      .mockResolvedValue({
        audits: [{ id: 'audit-1', websiteId: 'website-1', url: 'https://example.com', createdAt: '2026-12-07T21:05:00Z', durationMs: 40000, score: 95, scores: [], issues: [], actions: [] }],
        websites: [website],
        activeJobs: [],
      })
    renderList()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100)
    })
    expect(screen.getByText(/1 of 10 pages measured/)).toBeInTheDocument()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000)
    })
    expect(screen.getByText(/5 of 10 pages measured/)).toBeInTheDocument()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000)
    })
    expect(screen.getByText('Example')).toBeInTheDocument()
    expect(screen.queryByText(/in progress/i)).not.toBeInTheDocument()
    const callsAfterResolve = providerMocks.listAudits.mock.calls.length
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000)
    })
    expect(providerMocks.listAudits.mock.calls.length).toBe(callsAfterResolve)
  })

  it('shows completed audits and the running job together', async () => {
    providerMocks.listAudits.mockResolvedValue({
      audits: [{ id: 'audit-1', websiteId: 'website-1', url: 'https://example.com', createdAt: '2026-12-07T20:00:00Z', durationMs: 40000, score: 95, scores: [], issues: [], actions: [] }],
      websites: [website],
      activeJobs: [{
        id: 'job-1', websiteId: 'website-1', state: 'audit_running',
        createdAt: '2026-12-07T21:00:00Z', updatedAt: new Date().toISOString(),
      }],
    })
    renderList()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100)
    })
    expect(screen.getAllByText('Example')).toHaveLength(2)
    expect(screen.getByRole('link', { name: /View run/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /95/ })).toHaveAttribute('href', '/app/audits/audit-1')
  })
})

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
    vi.unstubAllEnvs()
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

  it('surfaces a stalled job instead of polling forever, and offers Audits instead of an immediate retry', async () => {
    renderRunPage()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUDIT_POLL_TIMEOUT_MS + 5_000)
    })
    expect(screen.getByText(/taking longer than expected/)).toBeInTheDocument()
    // A stalled job may still be running: no immediate resubmit — the
    // audit stays listed in Audits instead.
    expect(screen.getByRole('link', { name: /View Audits/ })).toHaveAttribute('href', '/app/audits')
    expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Contact us/ })).toHaveAttribute('href', '/contact')
  })

  it('retries a retryable failure in place, with plain language, instead of reloading the page', async () => {
    providerMocks.startAudit.mockRejectedValueOnce(new Error('Target page, context or browser has been closed'))
    renderRunPage()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100)
    })
    expect(screen.getByText(/The browser closed while loading this site/)).toBeInTheDocument()
    await act(async () => {
      screen.getByRole('button', { name: /try again/i }).click()
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100)
    })
    expect(providerMocks.startAudit).toHaveBeenCalledTimes(2)
    expect(screen.getByText('Your report is being built.')).toBeInTheDocument()
    expect(screen.queryByText(/The browser closed while loading this site/)).not.toBeInTheDocument()
  })

  it('offers Websites instead of a retry when the website is not part of the workspace', async () => {
    render(
      <MemoryRouter initialEntries={['/app/audits/new/run?website=missing-id']}>
        <NewAudit />
      </MemoryRouter>,
    )
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100)
    })
    expect(screen.getByText(/The requested website is not part of your workspace/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Go to Websites/ })).toHaveAttribute('href', '/app/websites')
    expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Contact us/ })).toHaveAttribute('href', '/contact')
    expect(providerMocks.startAudit).not.toHaveBeenCalled()
  })

  it('offers Plans instead of a retry when the monthly allowance is used up', async () => {
    providerMocks.startAudit.mockRejectedValueOnce(new Error("You've used all 10 audits for this month. Your allowance renews on 1 January."))
    renderRunPage()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100)
    })
    expect(screen.getByText(/used all 10 audits for this month/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /See plans/ })).toHaveAttribute('href', '/pricing')
    expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Contact us/ })).toHaveAttribute('href', '/contact')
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

  it('tells the user the audit stays listed in Audits instead of saying they can leave', async () => {
    renderRunPage()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100)
    })
    expect(screen.queryByText(/You do not need to keep this page open/)).not.toBeInTheDocument()
    expect(screen.getByText(/your audit keeps running and stays listed in/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Audits' })).toHaveAttribute('href', '/app/audits')
  })

  it('warns that a local audit stops when local dev stops', async () => {
    vi.stubEnv('VITE_LOCAL_AUDIT', 'true')
    renderRunPage()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100)
    })
    expect(screen.getByText(/keep this terminal running/)).toBeInTheDocument()
    expect(screen.getByText(/stops if local dev stops or the laptop sleeps/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Audits' })).toHaveAttribute('href', '/app/audits')
  })
})

describe('NewAudit under StrictMode', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    providerMocks.listAudits.mockResolvedValue({ audits: [], websites: [website] })
    providerMocks.startAudit.mockResolvedValue({ jobId: 'job-1', state: 'audit_queued', websiteId: 'website-1' })
    providerMocks.startAuditForUrl.mockResolvedValue({ jobId: 'job-1', state: 'audit_queued', websiteId: 'website-1' })
    providerMocks.getAudit.mockResolvedValue({
      id: 'audit-1', websiteId: 'website-1', url: 'https://example.com',
      createdAt: '2026-12-07T21:05:00Z', durationMs: 40000, score: 85, scores: [], issues: [], actions: [],
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  function renderRunPageStrict() {
    return render(
      <StrictMode>
        <MemoryRouter initialEntries={['/app/audits/new/run?url=https%3A%2F%2Fexample.com']}>
          <NewAudit />
          <LocationSpy />
        </MemoryRouter>
      </StrictMode>,
    )
  }

  it('navigates to the finished report when the job completes, despite the dev double-mount', async () => {
    // The audit is still running on the first poll, then completes.
    providerMocks.getAuditStatus
      .mockResolvedValueOnce({
        id: 'job-1', websiteId: 'website-1', state: 'audit_running',
        createdAt: '2026-12-07T21:00:00Z', updatedAt: '2026-12-07T21:00:00Z',
        progress: { pagesMeasured: 1, pagesTotal: 10, currentStep: 'measuring' },
      })
      .mockResolvedValue({
        id: 'job-1', websiteId: 'website-1', state: 'audit_ready', auditId: 'audit-1',
        createdAt: '2026-12-07T21:00:00Z', updatedAt: '2026-12-07T21:05:00Z',
      })
    renderRunPageStrict()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000)
    })
    expect(providerMocks.getAudit).toHaveBeenCalledWith('audit-1')
    expect(screen.getByTestId('location')).toHaveTextContent('/app/audits/audit-1')
  })

  it('shows the error state, not a hang, when the job fails retryable', async () => {
    providerMocks.getAuditStatus.mockResolvedValue({
      id: 'job-1', websiteId: 'website-1', state: 'audit_failed_retryable',
      createdAt: '2026-12-07T21:00:00Z', updatedAt: '2026-12-07T21:00:00Z',
      error: { code: 'AUDIT_EXECUTION_FAILED', message: 'The audit could not be completed.', retryable: true },
    })
    renderRunPageStrict()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000)
    })
    expect(screen.getByText('We could not complete the audit.')).toBeInTheDocument()
    expect(screen.getByText(/The audit could not be completed\./)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument()
  })
})
