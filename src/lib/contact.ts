/**
 * The support contact for Ottimo.
 *
 * This is the address the product's own mail already comes from: Supabase
 * sends sign-in and verification mail as Ottimo <badzerr@gmail.com>, so it
 * is the one monitored inbox a user can already reply to. There is no
 * separate support mailbox (ottimo.site does not resolve and has no mail),
 * so inventing a support@ address would be a dead route. If a dedicated
 * support address is ever set up, change it here and it follows everywhere.
 */
export const SUPPORT_EMAIL = 'badzerr@gmail.com'

export function supportMailto(subject?: string): string {
  const query = subject ? `?subject=${encodeURIComponent(subject)}` : ''
  return `mailto:${SUPPORT_EMAIL}${query}`
}
