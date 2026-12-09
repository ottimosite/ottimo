import { describe, expect, it } from 'vitest'
import { TenantRepository, STORAGE_SCHEMA_VERSION, tenantKey, type ServerStorageAdapter, type TenantPrincipal } from '../services/persistence'

const tenantA: TenantPrincipal = {
  userId: 'user-a',
  tenantId: 'tenant-a',
}

function adapter(): ServerStorageAdapter & { values: Map<string, unknown> } {
  const values = new Map<string, unknown>()
  return {
    values,
    async read<T>(key: string) {
      return values.get(key) as { schemaVersion: 1; tenantId: string; updatedAt: string; data: T } | undefined
    },
    async write<T>(key: string, value: { schemaVersion: 1; tenantId: string; updatedAt: string; data: T }) {
      values.set(key, value)
    },
  }
}

describe('production security regression boundary', () => {
  it('keeps tenant resource reads isolated even when another tenant id is known', async () => {
    const storage = adapter()
    const repository = new TenantRepository(storage)

    storage.values.set(tenantKey(tenantA, 'websites'), {
      schemaVersion: STORAGE_SCHEMA_VERSION,
      tenantId: 'tenant-a',
      updatedAt: new Date().toISOString(),
      data: [{ id: 'site-a', name: 'Tenant A', url: 'https://a.test', createdAt: '2026-09-20T00:00:00Z' }],
    })
    storage.values.set(tenantKey({ userId: 'user-b', tenantId: 'tenant-b' }, 'websites'), {
      schemaVersion: STORAGE_SCHEMA_VERSION,
      tenantId: 'tenant-b',
      updatedAt: new Date().toISOString(),
      data: [{ id: 'site-b', name: 'Tenant B', url: 'https://b.test', createdAt: '2026-09-20T00:00:00Z' }],
    })

    await expect(repository.listWebsites(tenantA)).resolves.toEqual([
      expect.objectContaining({ id: 'site-a' }),
    ])
    await expect(repository.listAuditsForWebsite(tenantA, 'site-b')).resolves.toEqual([])
  })

  it('requires an owned website before an audit can be persisted', async () => {
    const repository = new TenantRepository(adapter())

    await expect(repository.saveAudit(tenantA, {
      id: 'audit-b', websiteId: 'site-b', url: 'https://b.test', createdAt: '2026-09-20T00:00:00Z',
      durationMs: 100, scores: [], issues: [], actions: [],
    })).rejects.toThrow('WEBSITE_ACCESS_DENIED')
  })
})
