import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import handler from '../../netlify/functions/audit-start'
import { initialLifecycle, transitionLifecycle } from '../../src/services/account-lifecycle'
import { STORAGE_SCHEMA_VERSION, tenantKey, type PersistedEnvelope, type ServerStorageAdapter } from '../../src/services/persistence'

const { storageValues } = vi.hoisted(() => ({ storageValues: new Map<string, unknown>() }))

vi.mock('../../src/services/supabase-storage', () => ({
  createSupabaseStorageAdapter: (): ServerStorageAdapter => ({
    async read<T>(key: string) {
      return storageValues.get(key) as PersistedEnvelope<T> | undefined
    },
    async write<T>(key: string, value: PersistedEnvelope<T>) {
      storageValues.set(key, value)
    },
  }),
}))

const principal = { userId: 'user-1', tenantId: 'workspace-1' }

function token(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url')
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return header + '.' + body + '.signature'
}

function stubEnv() {
  vi.stubEnv('SUPABASE_URL', 'https://example.supabase.co')
  vi.stubEnv('SUPABASE_PUBLISHABLE_KEY', 'public-key')
  vi.stubEnv('SUPABASE_SECRET_KEY', 'secret-key')
  vi.stubEnv('OTTIMO_AUDIT_WORKER_SECRET', 'worker-secret')
}

function signedRequest(body: unknown): Request {
  return new Request('https://ottimo.test/.netlify/functions/audit-start', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      cookie: 'ottimo_auth=' + encodeURIComponent(token({ sub: 'user-1', exp: Math.floor(Date.now() / 1000) + 3600 })),
    },
    body: JSON.stringify(body),
  })
}

function seedVerifiedLifecycle() {
  let lifecycle = initialLifecycle('2026-09-25T20:00:00Z')
  lifecycle = transitionLifecycle(lifecycle, 'start_onboarding')
  lifecycle = transitionLifecycle(lifecycle, 'request_verification')
  lifecycle = transitionLifecycle(lifecycle, 'complete_verification')
  storageValues.set(tenantKey(principal, 'lifecycle'), {
    schemaVersion: STORAGE_SCHEMA_VERSION,
    tenantId: 'workspace-1',
    updatedAt: '2026-09-25T20:00:00Z',
    data: lifecycle,
  })
}

function websiteRecord() {
  return {
    id: 'website-1',
    workspace_id: 'workspace-1',
    name: 'Example',
    url: 'https://example.com',
    created_by: 'user-1',
    created_at: '2026-09-20T00:00:00Z',
  }
}

/**
 * Routes fetch by URL: session verification, tenant resolution, website
 * lookup/insert, then the background worker invocation.
 */
function mockSupabase(dedupe: unknown[] = [], byId: unknown[] = [websiteRecord()]) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input)
    const method = (init as RequestInit | undefined)?.method ?? 'GET'
    if (url.includes('/auth/v1/user')) {
      return new Response(JSON.stringify({ id: 'user-1', email_confirmed_at: '2026-09-24T22:00:00Z' }), { status: 200 })
    }
    if (url.includes('/rest/v1/workspace_members?select=workspace_id')) {
      return new Response(JSON.stringify([{ workspace_id: 'workspace-1' }]), { status: 200 })
    }
    if (url.includes('/rest/v1/workspaces?select=')) {
      return new Response(JSON.stringify([{
        id: 'workspace-1', name: 'My Ottimo workspace', created_by: 'user-1', created_at: '2026-09-20T00:00:00Z',
      }]), { status: 200 })
    }
    if (url.includes('/rest/v1/websites') && method === 'GET' && url.includes('url=eq.')) {
      return new Response(JSON.stringify(dedupe), { status: 200 })
    }
    if (url.includes('/rest/v1/websites') && method === 'GET' && url.includes('id=eq.')) {
      return new Response(JSON.stringify(byId), { status: 200 })
    }
    if (url.includes('/rest/v1/websites') && method === 'POST') {
      return new Response(JSON.stringify([websiteRecord()]), { status: 201 })
    }
    if (url.includes('/.netlify/functions/audit-site-background')) {
      return new Response(null, { status: 202 })
    }
    return new Response('unexpected request: ' + url, { status: 500 })
  })
}

describe('audit-start function', () => {
  beforeEach(() => {
    storageValues.clear()
    seedVerifiedLifecycle()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
  })

  it('returns 503 when the audit worker secret is not configured', async () => {
    vi.stubEnv('SUPABASE_URL', 'https://example.supabase.co')
    vi.stubEnv('SUPABASE_PUBLISHABLE_KEY', 'public-key')
    vi.stubEnv('SUPABASE_SECRET_KEY', 'secret-key')
    vi.stubEnv('OTTIMO_AUDIT_WORKER_SECRET', '')

    const response = await handler(signedRequest({ websiteId: 'website-1' }))
    expect(response.status).toBe(503)
    expect(await response.json()).toMatchObject({ error: { code: 'AUDIT_SERVICE_NOT_CONFIGURED' } })
  })

  it('queues an audit for a website id in the workspace', async () => {
    stubEnv()
    mockSupabase()

    const response = await handler(signedRequest({ websiteId: 'website-1' }))
    expect(response.status).toBe(202)
    const payload = await response.json() as { jobId: string; state: string; websiteId: string }
    expect(payload.state).toBe('audit_queued')
    expect(payload.websiteId).toBe('website-1')
    expect(payload.jobId).toBeTruthy()
  })

  it('returns 404 for a website id outside the workspace', async () => {
    stubEnv()
    mockSupabase([], [])

    const response = await handler(signedRequest({ websiteId: 'website-2' }))
    expect(response.status).toBe(404)
    expect(await response.json()).toMatchObject({ error: { code: 'WEBSITE_NOT_FOUND' } })
  })

  it('creates the website record for a bare URL and queues the audit', async () => {
    stubEnv()
    const fetchMock = mockSupabase()

    const response = await handler(signedRequest({ url: 'HTTPS://Example.COM:443/' }))
    expect(response.status).toBe(202)
    const payload = await response.json() as { jobId: string; state: string; websiteId: string }
    expect(payload.state).toBe('audit_queued')
    expect(payload.websiteId).toBe('website-1')

    // The insert stores the canonical URL.
    const posted = fetchMock.mock.calls.find(call => String(call[0]).endsWith('/rest/v1/websites'))
    expect(posted?.[1]).toMatchObject({
      method: 'POST',
      body: JSON.stringify({
        workspace_id: 'workspace-1',
        name: 'example.com',
        url: 'https://example.com',
        created_by: 'user-1',
      }),
    })
  })

  it('reuses the existing website for a URL that is already in the workspace', async () => {
    stubEnv()
    const fetchMock = mockSupabase([websiteRecord()])

    const response = await handler(signedRequest({ url: 'https://example.com/' }))
    expect(response.status).toBe(202)
    expect(await response.json()).toMatchObject({ websiteId: 'website-1' })
    expect(fetchMock).not.toHaveBeenCalledWith(
      expect.stringContaining('/rest/v1/websites'),
      expect.objectContaining({ method: 'POST' }),
    )
  })

  it('rejects an invalid URL without queueing', async () => {
    stubEnv()
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input).includes('/auth/v1/user')) {
        return new Response(JSON.stringify({ id: 'user-1', email_confirmed_at: '2026-09-24T22:00:00Z' }), { status: 200 })
      }
      if (String(input).includes('/rest/v1/workspace_members?select=workspace_id')) {
        return new Response(JSON.stringify([{ workspace_id: 'workspace-1' }]), { status: 200 })
      }
      if (String(input).includes('/rest/v1/workspaces?select=')) {
        return new Response(JSON.stringify([{
          id: 'workspace-1', name: 'My Ottimo workspace', created_by: 'user-1', created_at: '2026-09-20T00:00:00Z',
        }]), { status: 200 })
      }
      return new Response('unexpected request', { status: 500 })
    })

    const response = await handler(signedRequest({ url: 'not a url' }))
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ error: { code: 'INVALID_WEBSITE' } })
    expect(fetchMock).not.toHaveBeenCalledWith(
      expect.stringContaining('/rest/v1/websites'),
      expect.any(Object),
    )
  })
})
