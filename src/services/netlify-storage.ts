import { getDeployStore, getStore, type Store } from '@netlify/blobs'
import type { DurableObjectStore } from './durable-storage'
import { DurableServerStorageAdapter } from './durable-storage'

const STORE_NAME = 'ottimo-tenant-state'

export function createNetlifyBlobStore(context = process.env.CONTEXT): Store {
  // Do NOT request strong consistency here. @netlify/blobs throws
  // BlobsConsistencyError for every read/write with consistency 'strong'
  // when the runtime context has no uncachedEdgeURL, and the Netlify
  // Functions (Lambda) runtime does not inject one — so a store created
  // with 'strong' fails on its first get/set even though the store itself
  // was constructed fine. The default (eventual) consistency serves reads
  // from the edge URL the runtime does provide, which is all the lifecycle
  // read/write path needs.
  if (context === 'production') {
    return getStore({ name: STORE_NAME })
  }

  return getDeployStore({ name: STORE_NAME })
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
