import { seedAudits, seedWebsites } from '../data/mock'
import { storage } from './storage'
import type { Audit, Website } from '../types/domain'

/**
 * The Wikipedia seed data exists only so e2e and unit tests have a
 * deterministic workspace to render. It must never leak into a real
 * account: in production (and local dev) an empty workspace is empty,
 * and the pages render a genuine empty state instead of someone else's
 * audit presented as the signed-in user's own.
 */
const seedFallbackAllowed = import.meta.env.MODE === 'e2e' || import.meta.env.MODE === 'test'

export const localRepository = {
  audits(): Audit[] {
    const stored = storage.audits()
    if (stored.length) return stored
    return seedFallbackAllowed ? seedAudits : []
  },

  websites(): Website[] {
    const stored = storage.websites()
    if (stored.length) return stored
    return seedFallbackAllowed ? seedWebsites : []
  },

  saveAudits(audits: Audit[]): void {
    storage.saveAudits(audits)
  },

  saveWebsites(websites: Website[]): void {
    storage.saveWebsites(websites)
  },

  addAudit(audit: Audit): void {
    storage.saveAudits([...(seedFallbackAllowed ? seedAudits : []), ...storage.audits(), audit])
  },

  findAudit(id: string): Audit | undefined {
    return localRepository.audits().find(audit => audit.id === id)
  },

  findWebsite(id: string): Website | undefined {
    return localRepository.websites().find(website => website.id === id)
  },

  websiteForAudit(audit: Audit): Website | undefined {
    return localRepository.findWebsite(audit.websiteId)
  },
}
