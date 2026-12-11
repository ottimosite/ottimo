export type AuditCategory = 'performance' | 'accessibility' | 'seo' | 'technical' | 'ai'
export type AuditSeverity = 'critical' | 'high' | 'medium' | 'low'
export type MeasurementStatus = 'measured' | 'inferred' | 'unavailable'
export type CheckStatus = 'pass' | 'fail' | 'not_applicable' | 'unavailable'
export type HealthStatus = 'good' | 'needs-improvement' | 'needs-attention' | 'not-measured'
export interface AuditCategoryScore { category: AuditCategory; score?: number; checks: number; passed: number; failed: number; unavailable: number; weight: number }
export interface AuditHealth { score?: number; status: HealthStatus; measuredCategories: AuditCategory[]; excludedCategories: AuditCategory[]; checks: number; passed: number; failed: number; unavailable: number; categoryScores: AuditCategoryScore[]; methodology: string }
export type AuditErrorCode = 'invalid_url' | 'security_blocked' | 'dns_failure' | 'timeout' | 'navigation_failed' | 'response_too_large' | 'browser_error' | 'audit_failed'
export interface AuditError { code: AuditErrorCode; message: string; recoverable: boolean }
export interface AuditEvidence { id:string; category:AuditCategory; kind:'dom'|'network'|'timing'|'accessibility'|'http'|'resource'; description:string; value?:string|number|boolean; unit?:string; source:'playwright'|'browser-performance'|'axe-core'|'server-fetch'; url?:string; selector?:string; observedAt:string }
export interface AuditMeasurement { id:string; category:AuditCategory; metric:string; value?:number; unit?:string; status:MeasurementStatus; source?:string; evidenceIds:string[] }
export interface AuditCheck { id:string; category:AuditCategory; criterion:string; status:CheckStatus; message:string; evidenceIds:string[] }
export interface AuditFinding { id:string; category:AuditCategory; severity:AuditSeverity; title:string; summary:string; impact:string; recommendation:string; scope:'page'|'resource'|'site'; selector?:string; resourceUrl?:string; evidenceIds:string[] }
export interface TechnologySignal { name: string; category: 'cms' | 'framework' | 'analytics' | 'hosting' | 'cdn' | 'library' | 'commerce'; confidence: 'high' | 'medium' | 'low'; evidence: string }
export interface SearchVisibilityProfile { titlePresent: boolean; titleLength?: number; metaDescriptionPresent: boolean; metaDescriptionLength?: number; canonicalPresent: boolean; canonicalUrl?: string; canonicalSameOrigin?: boolean; canonicalNormalised?: boolean; robotsIndexable?: boolean; h1Count: number; structuredDataCount: number; openGraphPresent: boolean; twitterCardPresent: boolean; sitemapLinked: boolean }
/**
 * What the engine observed about a site's readiness for AI systems,
 * fetched once per origin per audit from the site's own public files.
 * `llmsTxt`/`robots` are null when the fetch itself failed (network
 * error, timeout, or the target failing the SSRF check) — the checks
 * then report 'unavailable' instead of inventing an answer. A
 * non-200 HTTP status is a real observation (the file is absent or
 * not retrievable) and is recorded on `status`, not hidden.
 */
export interface AiReadinessProfile {
  llmsTxt: { status: number; bytes: number; headings: number; links: number } | null
  robots: { status: number; groups: Array<{ userAgents: string[]; disallow: string[]; allow: string[] }>; sitemaps: string[] } | null
}
export interface SocialPresenceProfile { profiles: string[]; shareMetadata: string[]; socialScripts: string[] }
export interface AuditDiagnostics { code: AuditErrorCode; stage: 'validation' | 'dns' | 'navigation' | 'collection' | 'analysis' | 'unknown'; message: string; technicalDetails?: string; targetUrl?: string; pageUrl?: string; retryable: boolean }
export interface ResourceSnapshot { url:string; type:string; status?:number; contentType?:string; transferSize?:number; encodedBodySize?:number; decodedBodySize?:number; durationMs?:number; failed?:boolean }
export interface PageSnapshot { requestedUrl:string; finalUrl:string; status:number; statusText:string; contentType:string; redirectChain:string[]; html:string; title:string; language?:string; secureContext:boolean; timing:{dnsMs?:number;connectionMs?:number;requestMs?:number;ttfbMs?:number;domContentLoadedMs?:number;loadMs?:number;fcpMs?:number;lcpMs?:number;cls?:number;inpMs?:number;inpSynthetic?:boolean;inpInteractions?:number;transferSize?:number;encodedBodySize?:number;decodedBodySize?:number}; resources:ResourceSnapshot[]; requestFailures:Array<{url:string;errorText:string}>; accessibility:{violations:Array<{id:string;impact?:string;help:string;description:string;nodes:Array<{target:string[];html?:string;failureSummary?:string}>}>;ran?:boolean;passes?:string[];inapplicable?:string[];incomplete?:string[]}; technology?: TechnologySignal[]; searchVisibility?: SearchVisibilityProfile; socialPresence?: SocialPresenceProfile; aiReadiness?: AiReadinessProfile }
export interface AuditRequest { url:string; timeoutMs?:number; categories?:AuditCategory[]; viewport?:{width:number;height:number} }

/**
 * Real progress from a running site audit, for the run page. The total
 * is unknown until discovery has built the page queue (the first page
 * is measured before any sitemap or link is seen), so it is optional:
 * a progress update without a total is "N pages measured so far", never
 * a guessed percentage. The worker writes these numbers into the
 * AuditJob as the run proceeds; nothing here is estimated or animated.
 */
export type AuditProgressStep = 'discovering' | 'measuring'
export interface AuditProgress {
  pagesMeasured: number
  pagesTotal?: number
  currentStep: AuditProgressStep
}
export type AuditProgressCallback = (progress: AuditProgress) => void | Promise<void>
export interface AuditRuleContext { page:PageSnapshot; evidence:AuditEvidence[]; measurements:AuditMeasurement[]; checks:AuditCheck[]; findings:AuditFinding[] }
export interface AuditReport {
  health?: AuditHealth; diagnostics?: AuditDiagnostics; engineVersion:string; run:{id:string;status:'completed'|'failed';startedAt:string;completedAt:string;durationMs:number}; page?:PageSnapshot; error?:AuditError; measurements:AuditMeasurement[]; checks:AuditCheck[]; findings:AuditFinding[]; evidence:AuditEvidence[] }
