import { describe, expect, it } from 'vitest'
import {
  assertLocalApiUrl,
  buildEnvContent,
  generateWorkerSecret,
  parseSupabaseStatus,
} from './setup-local.mjs'

// Deliberately fake keys — test fixtures, not secrets.
const ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiJ9.test-anon'
const SERVICE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.test-service'

const TEXT_STATUS = `
        API URL: http://127.0.0.1:54321
     GraphQL URL: http://127.0.0.1:54321/graphql/v1
          DB URL: postgresql://postgres:postgres@127.0.0.1:54322/postgres
      Studio URL: http://127.0.0.1:54323
    Inbucket URL: http://127.0.0.1:54324
      JWT secret: super-secret-jwt-token-with-at-least-32-characters-long
        anon key: ${ANON_KEY}
service_role key: ${SERVICE_KEY}
`

describe('parseSupabaseStatus', () => {
  it('reads the plain-text form', () => {
    expect(parseSupabaseStatus(TEXT_STATUS)).toEqual({
      apiUrl: 'http://127.0.0.1:54321',
      anonKey: ANON_KEY,
      serviceRoleKey: SERVICE_KEY,
    })
  })

  it('reads the JSON form', () => {
    const output = JSON.stringify({
      API_URL: 'http://127.0.0.1:54321',
      ANON_KEY: ANON_KEY,
      SERVICE_ROLE_KEY: SERVICE_KEY,
    })
    expect(parseSupabaseStatus(output)).toEqual({
      apiUrl: 'http://127.0.0.1:54321',
      anonKey: ANON_KEY,
      serviceRoleKey: SERVICE_KEY,
    })
  })

  it('throws when a value is missing', () => {
    expect(() => parseSupabaseStatus('API URL: http://127.0.0.1:54321\n')).toThrow(/anon key/)
  })
})

describe('assertLocalApiUrl', () => {
  it('accepts localhost URLs', () => {
    expect(assertLocalApiUrl('http://127.0.0.1:54321')).toBe('http://127.0.0.1:54321')
    expect(assertLocalApiUrl('http://localhost:54321')).toBe('http://localhost:54321')
  })

  it('refuses a hosted project URL', () => {
    expect(() => assertLocalApiUrl('https://syeipxngeyvyynezsvxc.supabase.co')).toThrow(/non-local/)
  })

  it('refuses a non-URL', () => {
    expect(() => assertLocalApiUrl('not-a-url')).toThrow(/not a valid URL/)
  })
})

describe('generateWorkerSecret', () => {
  it('returns 64 hex characters and differs every time', () => {
    const first = generateWorkerSecret()
    const second = generateWorkerSecret()
    expect(first).toMatch(/^[0-9a-f]{64}$/)
    expect(second).not.toBe(first)
  })
})

describe('buildEnvContent', () => {
  const values = {
    SUPABASE_URL: 'http://127.0.0.1:54321',
    SUPABASE_PUBLISHABLE_KEY: ANON_KEY,
    SUPABASE_SECRET_KEY: SERVICE_KEY,
    OTTIMO_AUDIT_WORKER_SECRET: 'generated-secret',
    VITE_AUTH_REQUIRED: 'true',
  }

  it('writes all managed keys into an empty file', () => {
    const content = buildEnvContent('', values)
    for (const [key, value] of Object.entries(values)) {
      expect(content).toContain(`${key}=${value}\n`)
    }
    expect(content.endsWith('\n')).toBe(true)
  })

  it('preserves unmanaged lines and replaces managed ones', () => {
    const existing = '# my notes\nSITE_URL=https://example.test\nSUPABASE_URL=https://old.example.co\nVITE_AUTH_REQUIRED=false\n'
    const content = buildEnvContent(existing, values)
    expect(content).toContain('# my notes\n')
    expect(content).toContain('SITE_URL=https://example.test\n')
    expect(content).toContain('SUPABASE_URL=http://127.0.0.1:54321\n')
    expect(content).not.toContain('https://old.example.co')
    expect(content).toContain('VITE_AUTH_REQUIRED=true\n')
  })

  it('keeps an existing worker secret instead of regenerating it', () => {
    const existing = 'OTTIMO_AUDIT_WORKER_SECRET=already-set\n'
    const content = buildEnvContent(existing, values)
    expect(content).toContain('OTTIMO_AUDIT_WORKER_SECRET=already-set\n')
    expect(content).not.toContain('generated-secret')
  })
})
