import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AUDIT_POLL_TIMEOUT_MS, NewAudit } from './Audits'

const providerMocks = vi.hoisted(() => ({
  listAudits: vi.fn(),
  startAudit: vi.fn(),
  startAuditForUrl: vi.fn(),
  getAuditStatus: vi.fn(),
  getAudit: vi.fn(),
}))

vi.mock('../../services/server-audit', () => ({
  ServerAuditProvider: class {
    listAudits = providerMocks.listAudits
    startAudit = providerMocks.startAudit
    startAuditForUrl = providerMocks.startAuditForUrl
    getAuditStatus = providerMocks.getAuditStatus
    getAudit = providerMocks.getAudit
  },
}))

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

  it('surfaces a stalled job instead of polling forever', async () => {
    renderRunPage()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUDIT_POLL_TIMEOUT_MS + 5_000)
    })
    expect(screen.getByText(/taking longer than expected/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument()
  })
})
