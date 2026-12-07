import { describe, expect, it, vi } from 'vitest'
import { createNetlifyBlobStore, NetlifyBlobObjectStore, getNetlifyStorageScope } from './netlify-storage'
import { getDeployStore, getStore } from '@netlify/blobs'

vi.mock('@netlify/blobs', () => ({
  getStore: vi.fn().mockReturnValue({}),
  getDeployStore: vi.fn().mockReturnValue({}),
}))

describe('Netlify storage integration', () => {
  it('isolates production and non-production storage scopes', () => {
    expect(getNetlifyStorageScope('production')).toBe('production')
    expect(getNetlifyStorageScope('deploy-preview')).toBe('deploy')
    expect(getNetlifyStorageScope('branch-deploy')).toBe('deploy')
    expect(getNetlifyStorageScope(undefined)).toBe('deploy')
  })

  it('creates both stores without strong consistency', () => {
    // Strong consistency makes @netlify/blobs throw BlobsConsistencyError
    // on every read/write in the Functions runtime, which has no
    // uncachedEdgeURL — so neither store may request it.
    createNetlifyBlobStore('production')
    expect(getStore).toHaveBeenCalledWith({ name: 'ottimo-tenant-state' })

    createNetlifyBlobStore('deploy-preview')
    expect(getDeployStore).toHaveBeenCalledWith({ name: 'ottimo-tenant-state' })
  })

  it('maps the provider API to the provider-independent object store contract', async () => {
    const get = vi.fn().mockResolvedValue({ schemaVersion: 1, tenantId: 'tenant-1', data: [] })
    const setJSON = vi.fn().mockResolvedValue(undefined)
    const adapter = new NetlifyBlobObjectStore({ get, setJSON })

    await expect(adapter.get('tenant/tenant-1/websites')).resolves.toEqual({
      schemaVersion: 1,
      tenantId: 'tenant-1',
      data: [],
    })
    await adapter.set('tenant/tenant-1/websites', { schemaVersion: 1 })

    expect(get).toHaveBeenCalledWith('tenant/tenant-1/websites', {
      type: 'json',
    })
    expect(setJSON).toHaveBeenCalledWith('tenant/tenant-1/websites', { schemaVersion: 1 })
  })
})
