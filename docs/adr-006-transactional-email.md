# ADR-006: Transactional email — custom Gmail SMTP today, Resend tentative

- Status: Accepted
- Date: 2026-12-08
- Related: #154, #326
- Scope: how Ottimo sends authentication email (sign-in links, email confirmation), and what replaces it

## Context

Ottimo's sign-in is passwordless: the only way in is an emailed link. If email does not arrive, nobody can sign in, create an account, or change an email address. Email delivery is therefore on the critical path for the whole product, not a notification nicety.

ADR-001 §4 decided this: Resend as the transactional email provider, connected to Supabase Auth via custom SMTP, with a dedicated sending identity/domain. **That decision was not implemented as written.** What is live today is different, and this record corrects it:

- **Live:** custom SMTP configured in the Supabase dashboard, using Gmail (`smtp.gmail.com:587`), sender `Ottimo` from the operator's personal Gmail address, authenticated with a Gmail app password entered by Adrian on 2026-12-07. The Confirm-signup and Magic-link templates send a `TokenHash` to `/.netlify/functions/auth-verify` (see the README's authentication boundary); the emailed link only redirects, and only an explicit "Sign me in" POST verifies the token.

> Note (8 December 2026): the operator's exact email address was removed from this record for privacy. The live sender is still the same personal Gmail account, configured in the Supabase dashboard — not in this repo.
- **Why Gmail, why then:** Supabase's built-in sender is limited to 2 auth emails per hour per project. During the sign-in work on 2026-12-07 that limit was hit repeatedly ("Too many requests"), and custom SMTP was the fix. Gmail was chosen the same day because it was the quickest option that needed no domain: Adrian already had the account, and an app password could be created immediately. Supabase warned that Gmail is for personal rather than transactional mail; the settings were saved anyway.
- **Resend is still the tentative long-term plan**, not a decided one: Resend with a proper domain, once `ottimo.site` resolves and a domain can be verified. It needs Adrian's go-ahead and a verified domain; neither exists yet. Nothing about Resend is configured anywhere today.

## Decision

Keep custom Gmail SMTP as the live sender for now. Resend on a proper domain remains the tentative long-term plan, to be decided and implemented only when there is a verified domain and a reason to move — not on a schedule.

The sending identity stays the operator's personal Gmail address until that move. No second sending identity is introduced, and no marketing email goes through this channel: it carries sign-in links, email confirmation, and email-change confirmation only.

## Alternatives considered

### A. Resend now, as ADR-001 decided

Not implemented on 2026-12-07 because it needs a verified domain, and `ottimo.site` does not resolve. Setting up Resend would have meant registering or verifying a domain first, which was slower than the Gmail app password that unblocked sign-in the same day. This remains the intended direction, not a rejected one.

### B. Supabase's built-in sender

Rejected by experience, not by preference. The 2-emails-per-hour limit made sign-in testing impossible and would have made real sign-ins fail under any load. It is not viable for a product whose only sign-in route is email.

### C. A dedicated transactional provider other than Resend (e.g. Postmark, SendGrid)

Not evaluated. Resend was already the ADR-001 choice and is the named tentative plan; evaluating a second provider before there is a domain to send from would be work with no decision attached to it.

## Failure behaviour

- **Gmail app password revoked:** if the Google password changes, the app password may be revoked and Supabase can no longer send. Sign-in, sign-up and email change all stop with no fallback sender. The fix is generating a new app password and re-entering it in the Supabase dashboard — a manual step only Adrian can do, and there is no monitoring that would notice the failure before a user reports it.
- **Gmail rate or abuse limits:** Gmail's sending limits apply, and they are not Ottimo's to configure. A burst of sign-in requests can be throttled by Google rather than by Ottimo's own rate limiter.
- **Deliverability:** mail from a personal Gmail account is more likely to land in spam than mail from a verified domain, and the sender domain (`gmail.com`) is not Ottimo's — the product's emails do not come from an address the product owns. The verification link is token-hash based, so a spam-folder delay does not create the pre-click consumption problem the old implicit flow had, but a missing email still looks identical to a broken product from the user's side.
- **Privacy:** authentication email content transits Google's mail infrastructure under a personal account. The privacy documentation must describe that honestly; the ADR-001 note about Resend storing message data in the United States does not describe the live setup and must not be quoted as if it did.
- **Resend migration (when it happens):** the move is a Supabase dashboard change (SMTP host, credentials, sender identity) plus updated privacy documentation. No code change is expected: the templates, the token-hash flow and `auth-verify` are provider-independent.

## Consequences

### Positive

- Sign-in works today with no domain, no new account, and no spend.
- The token-hash flow means a delayed or spam-foldered email is an inconvenience, not a security failure.
- The migration path is small and well understood when the domain exists.

### Costs / trade-offs

- The product's only sign-in route depends on a personal Gmail account and an app password that can be silently revoked.
- There is no delivery monitoring, no bounce handling, and no second sender.
- The sender identity is not the product's own domain, which is a trust and deliverability cost that grows with real usage.

## References

- ADR-001 §4 (Resend decision, not implemented as written — superseded by this record for the live setup)
- `docs/deployment.md` (Supabase Auth configuration: Site URL, custom SMTP, token-hash templates)
- README.md (authentication boundary; email delivery via custom SMTP)
- Issue #154: missing ADRs (this record is one of the ADRs it tracks)
