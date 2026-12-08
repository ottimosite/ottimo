/**
 * Translate a failed page's engine error into plain language for the
 * partial-audit banner. The raw engine message — for example
 * "page.content: Target page, context or browser has been closed" — is
 * Playwright jargon that means nothing to the person reading the report;
 * the stored audit keeps the raw message for diagnostics, but the user
 * sees what happened in their terms.
 */
export function plainPageFailureMessage(page: { code?: string; message?: string }): string {
  const message = page.message ?? ''
  // The closed-browser failure can surface under more than one code
  // (the collector's liveness check reports it as browser_error, but a
  // crash between the check and the next call still surfaces the raw
  // Playwright message), so match the message as well as the code.
  if (/target page, context or browser has been closed/i.test(message) || page.code === 'browser_error') {
    return 'The browser closed while loading this page.'
  }
  switch (page.code) {
    case 'timeout':
      return 'This page took too long to load.'
    case 'security_blocked':
      return 'This page couldn’t be audited for safety reasons.'
    case 'http_error':
      return 'This page returned an error.'
    case 'navigation_failed':
      return 'This page couldn’t be loaded.'
    case 'dns_failure':
      return 'This page’s address couldn’t be found.'
    case 'invalid_url':
      return 'This page’s address isn’t valid.'
    case 'response_too_large':
      return 'This page is too large to audit.'
    case 'audit_failed':
    default:
      return 'This page couldn’t be measured.'
  }
}
