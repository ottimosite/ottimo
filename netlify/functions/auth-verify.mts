import { authCookieHeader } from '../../src/services/supabase-auth'
import { verifyEmailToken } from '../../src/services/supabase-email-auth'
import { SupabaseWorkspaceRepository } from '../../src/services/supabase-tenant-repository'
import { createNetlifyStorageAdapter } from '../../src/services/netlify-storage'
import { completeVerifiedLifecycle } from '../../src/services/verification-lifecycle'

const errorRedirect = '/auth/error?code=invalid-or-expired'
const successRedirect = '/app/audits/new'

export default async (request: Request) => {
  if (request.method !== 'GET') return new Response('Method not allowed.', { status: 405 })

  const supabaseUrl = process.env.SUPABASE_URL
  const supabasePublishableKey = process.env.SUPABASE_PUBLISHABLE_KEY
  const supabaseSecretKey = process.env.SUPABASE_SECRET_KEY
  if (!supabaseUrl || !supabasePublishableKey || !supabaseSecretKey) {
    return new Response('Authentication is not configured.', { status: 503 })
  }

  const url = new URL(request.url)
  const tokenHash = url.searchParams.get('token_hash') ?? ''
  const type = url.searchParams.get('type') ?? ''

  try {
    const session = await verifyEmailToken(
      { url: supabaseUrl, publishableKey: supabasePublishableKey },
      tokenHash,
      type,
    )

    const workspaceRepository = new SupabaseWorkspaceRepository({
      url: supabaseUrl,
      secretKey: supabaseSecretKey,
    })

    const principal = await completeVerifiedLifecycle(
      session.userId,
      workspaceRepository,
      createNetlifyStorageAdapter(),
    )

    let location = successRedirect
    try {
      const websites = await workspaceRepository.listWebsites(principal.tenantId)
      const website = websites[0]
      if (website?.url) location = `/app/audits/new?url=${encodeURIComponent(website.url)}`
    } catch {
      // The account is verified and the session is established. If the website
      // lookup fails, still let the user reach the audit setup screen; they can
      // enter the address there rather than failing the whole onboarding.
    }

    return new Response(null, {
      status: 303,
      headers: {
        location,
        'cache-control': 'no-store',
        'set-cookie': authCookieHeader(session.accessToken, session.expiresIn),
      },
    })
  } catch {
    return new Response(null, {
      status: 303,
      headers: {
        location: errorRedirect,
        'cache-control': 'no-store',
      },
    })
  }
}
