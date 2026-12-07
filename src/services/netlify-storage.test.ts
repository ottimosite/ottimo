import { describe, expect, it, vi } from 'vitest'
import { createNetlifyBlobStore, NetlifyBlobObjectStore, getNetlifyStorageScope } from './netlify-storage'

const { getStoreMock, getDeployStoreMock } = vi.hoisted(() => ({
  getStoreMock: vi.fn(() => ({ get: vi.fn(), setJSON: vi.fn() })),
  getDeployStoreMock: vi.fn(() => ({ get: vi.fn(), setJSON: vi.fn() })),
}))

vi.mock('@netlify/blobs', () => ({
  getStore: getStoreMock,
  getDeployStore: getDeployStoreMock,
}))

describe('Netlify storage integration', () => {
  it('isolates production and non-production storage scopes', () => {
    expect(getNetlifyStorageScope('production')).toBe('production')
    expect(getNetlifyStorageScope('deploy-preview')).toBe('deploy')
    expect(getNetlifyStorageScope('branch-deploy')).toBe('deploy')
    expect(getNetlifyStorageScope(undefined)).toBe('deploy')
  })

  it('opens blob stores without strong consistency', () => {
    // Netlify Functions do not provide `uncachedEdgeURL`, so a store opened
    // with `consistency: 'strong'` throws BlobsConsistencyError on every
    // read and write. That was the live sign-in failure: the token verified
    // fine, but the lifecycle could never be read or written, and no blob
    // was ever persisted for the site. Eventual consistency is the default
    // and works in Functions.
    createNetlifyBlobStore('production')
    expect(getStoreMock).toHaveBeenCalledWith({ name: 'ottimo-tenant-state', consistency: 'eventual' })

    createNetlifyBlobStore('deploy-preview')
    expect(getDeployStoreMock).toHaveBeenCalledWith({ name: 'ottimo-tenant-state', consistency: 'eventual' })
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
