import { getDeployStore, getStore, type Store } from '@netlify/blobs'
import type { DurableObjectStore } from './durable-storage'
import { DurableServerStorageAdapter } from './durable-storage'

const STORE_NAME = 'ottimo-tenant-state'

// Netlify Blobs must use eventual consistency here. Strong consistency
// requires the runtime to provide an `uncachedEdgeURL`, which Netlify
// Functions do not: @netlify/blobs throws `BlobsConsistencyError` on every
// read and write of a strongly-consistent store in that environment, before
// any network call. That made every lifecycle read/write fail, so completing
// verification always failed even though the token itself was valid — and no
// blob was ever persisted for the site. Eventual consistency is the default
// and works in Functions; the dashboard reads that follow sign-in happen
// after the redirect, by which time the write has propagated.
export function createNetlifyBlobStore(context = process.env.CONTEXT): Store {
  if (context === 'production') {
    return getStore({ name: STORE_NAME, consistency: 'eventual' })
  }

  return getDeployStore({ name: STORE_NAME, consistency: 'eventual' })
}

export class NetlifyBlobObjectStore implements DurableObjectStore {
  constructor(private readonly store: Pick<Store, 'get' | 'setJSON'>) {}

  async get<T>(key: string): Promise<T | null> {
    return this.store.get(key, { type: 'json' }) as Promise<T | null>
  }

  async set<T>(key: string, value: T): Promise<void> {
    await this.store.setJSON(key, value)
  }
}

export function createNetlifyStorageAdapter(context = process.env.CONTEXT): DurableServerStorageAdapter {
  return new DurableServerStorageAdapter(new NetlifyBlobObjectStore(createNetlifyBlobStore(context)))
}

export function getNetlifyStorageScope(context = process.env.CONTEXT): 'production' | 'deploy' {
  return context === 'production' ? 'production' : 'deploy'
}
