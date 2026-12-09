import { SupabaseRequestAuthenticator } from '../../src/services/supabase-auth'
import { SupabaseWorkspaceRepository } from '../../src/services/supabase-tenant-repository'
import { canonicaliseUrl } from '../../src/lib/validation'
import { MAX_WEBSITES_PER_WORKSPACE, websiteLimitMessage } from '../../src/services/audit-usage'

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
})

export default async (request: Request) => {
  if (request.method !== 'POST') return json(405, { error: 'Method not allowed.' })

  const supabaseUrl = process.env.SUPABASE_URL
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY
  const secretKey = process.env.SUPABASE_SECRET_KEY
  if (!supabaseUrl || !publishableKey || !secretKey) return json(503, { error: 'Authentication is not configured.' })

  try {
    const input = await request.json() as { name?: unknown; url?: unknown }
    const name = typeof input.name === 'string' ? input.name.trim() : ''
    const canonicalUrl = typeof input.url === 'string' ? canonicaliseUrl(input.url) : ''
    if (!name || name.length > 160 || !canonicalUrl) {
      return json(400, { error: { code: 'INVALID_WEBSITE', message: 'A name and a valid http(s) URL are required.' } })
    }

    const workspaceRepository = new SupabaseWorkspaceRepository({ url: supabaseUrl, secretKey })
    const authenticator = new SupabaseRequestAuthenticator(
      { url: supabaseUrl, publishableKey },
      userId => workspaceRepository.resolveTenant(userId),
    )
    const session = await authenticator.verify(request)
    if (!session) return json(401, { error: { code: 'AUTHENTICATION_REQUIRED', message: 'Authentication is required.' } })

    // M6 metering: 1 website per workspace on the free tier (Adrian,
    // 2026-12-09 — the differentiator between tiers is the expert
    // hands-on work, not the website count). The cap lives in
    // FREE_TIER_LIMITS (audit-usage.ts) so M5 can raise it per plan.
    // Re-adding a URL the workspace already has returns the existing
    // record (createWebsite dedupes by canonical URL) — a duplicate is
    // not a new site, never counts against the cap and never hits the
    // cap error. The message deliberately does not promise website
    // removal — there is no way to remove a website yet (S6, still open).
    const websites = await workspaceRepository.listWebsites(session.tenantId)
    const existing = websites.find(site => canonicaliseUrl(site.url) === canonicalUrl)
    if (!existing && websites.length >= MAX_WEBSITES_PER_WORKSPACE) {
      return json(429, { error: { code: 'WEBSITE_LIMIT_REACHED', message: websiteLimitMessage() } })
    }

    // createWebsite dedupes by canonical URL, so adding a website that is
    // already in the workspace returns the existing record.
    const website = await workspaceRepository.createWebsite(session.tenantId, session.userId, name, canonicalUrl)
    return json(200, {
      website: {
        id: website.id,
        name: website.name,
        url: website.url,
        createdAt: website.createdAt,
      },
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The website could not be added.'
    return json(500, { error: { code: message, message: 'The website could not be added.' } })
  }
}
