import { authCookieHeader } from '../../src/services/supabase-auth'
import { verifyEmailToken } from '../../src/services/supabase-email-auth'
import { SupabaseWorkspaceRepository } from '../../src/services/supabase-tenant-repository'
import { createNetlifyStorageAdapter } from '../../src/services/netlify-storage'
import { completeVerifiedLifecycle } from '../../src/services/verification-lifecycle'

const errorRedirect = '/auth/error?code=invalid-or-expired'
const successRedirect = '/app/dashboard'
const validTypes = ['email', 'signup', 'magiclink']

function isValidTokenHash(tokenHash: string): boolean {
  return tokenHash.length > 0 && tokenHash.length <= 2048
}

function confirmRedirect(tokenHash: string, type: string): string {
  return `/auth/confirm?token_hash=${encodeURIComponent(tokenHash)}&type=${encodeURIComponent(type)}`
}

function redirect(location: string): Response {
  return new Response(null, {
    status: 303,
    headers: { location, 'cache-control': 'no-store' },
  })
}

async function parseVerificationParams(request: Request): Promise<{ tokenHash: string; type: string }> {
  const contentType = request.headers.get('content-type') ?? ''
  const body = await request.text()
  if (contentType.includes('application/json')) {
    const payload = JSON.parse(body) as { tokenHash?: unknown; token_hash?: unknown; type?: unknown }
    return {
      tokenHash: typeof payload.tokenHash === 'string'
        ? payload.tokenHash
        : typeof payload.token_hash === 'string' ? payload.token_hash : '',
      type: typeof payload.type === 'string' ? payload.type : '',
    }
  }
  const params = new URLSearchParams(body)
  return {
    tokenHash: params.get('token_hash') ?? '',
    type: params.get('type') ?? '',
  }
}

export default async (request: Request) => {
  if (request.method !== 'GET' && request.method !== 'POST') {
    return new Response('Method not allowed.', { status: 405 })
  }

  const supabaseUrl = process.env.SUPABASE_URL
  const supabasePublishableKey = process.env.SUPABASE_PUBLISHABLE_KEY
  const supabaseSecretKey = process.env.SUPABASE_SECRET_KEY
  if (!supabaseUrl || !supabasePublishableKey || !supabaseSecretKey) {
    return new Response('Authentication is not configured.', { status: 503 })
  }

  if (request.method === 'GET') {
    // The emailed link lands here, but nothing is verified yet. A bare GET
    // that verified immediately would let a link preview, prefetcher or
    // scanner spend the single-use token before the user clicks it, so the
    // token is only consumed by the explicit POST from /auth/confirm.
    const url = new URL(request.url)
    const tokenHash = url.searchParams.get('token_hash') ?? ''
    const type = url.searchParams.get('type') ?? ''
    if (!isValidTokenHash(tokenHash) || !validTypes.includes(type)) return redirect(errorRedirect)
    return redirect(confirmRedirect(tokenHash, type))
  }

  try {
    const { tokenHash, type } = await parseVerificationParams(request)
    const session = await verifyEmailToken(
      { url: supabaseUrl, publishableKey: supabasePublishableKey },
      tokenHash,
      type,
    )

    const workspaceRepository = new SupabaseWorkspaceRepository({
      url: supabaseUrl,
      secretKey: supabaseSecretKey,
    })

    await completeVerifiedLifecycle(
      session.userId,
      workspaceRepository,
      createNetlifyStorageAdapter(),
    )

    return new Response(null, {
      status: 303,
      headers: {
        location: successRedirect,
        'cache-control': 'no-store',
        'set-cookie': authCookieHeader(session.accessToken, session.expiresIn),
      },
    })
  } catch {
    return redirect(errorRedirect)
  }
}
