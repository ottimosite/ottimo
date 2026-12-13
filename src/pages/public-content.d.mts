/**
 * Types for public-content.mjs — the shared public-copy module imported by
 * both the React app and scripts/generate-public-pages.mjs (S5).
 */

export type PublicSegment =
  | string
  | { text: string; href: string }
  | { strong: string }
  | { code: string }

export interface PublicSection {
  title: string
  paragraphs: PublicSegment[][]
}

export interface PublicItem {
  title: string
  body: string
}

export interface PublicLegalPage {
  eyebrow: string
  metaTitle: string
  description: string
  heading: string
  intro: string
  sections: PublicSection[]
}

export interface PublicContent {
  chrome: {
    brand: string
    cta: { label: string; href: string }
    primaryNav: [string, string][]
    footerLinks: [string, string][]
    footerLines: string[]
  }
  coverage: { title: string; body: string; status: string }[]
  plannedCoverage: { title: string; label: string; body: string }
  pageCta: { eyebrow: string; heading: string; body: string }
  home: {
    metaTitle: string
    description: string
    eyebrow: string
    headingLead: string
    headingEmphasis: string
    heroKicker: string
    heroCopy: string
    secondaryCta: { label: string; href: string }
    ethos: string[]
    preview: {
      eyebrow: string
      status: string
      domain: string
      title: string
      body: string
      evidenceLabel: string
      evidenceValue: string
      evidenceSupport: string
      actionLabel: string
      action: string
      note: string
      linkLabel: string
      linkHref: string
    }
    trust: PublicItem[]
    education: { eyebrow: string; heading: string; body: string; steps: PublicItem[] }
    method: { eyebrow: string; heading: string; body: string; steps: PublicItem[] }
    coverageSection: { eyebrow: string; heading: string; body: string }
    output: { eyebrow: string; heading: string; body: string; items: PublicItem[] }
    principles: { eyebrow: string; heading: string; items: PublicItem[] }
    faq: { eyebrow: string; heading: string; items: { question: string; answer: string }[] }
  }
  howItWorks: {
    eyebrow: string
    metaTitle: string
    heading: string
    intro: string
    coverageSection: { eyebrow: string; heading: string; body: string }
    flow: { eyebrow: string; heading: string; steps: PublicItem[] }
    output: { eyebrow: string; heading: string; body: string; items: string[] }
  }
  evidenceModel: {
    eyebrow: string
    metaTitle: string
    heading: string
    intro: string
    evidence: {
      eyebrow: string
      heading: string
      body: string
      items: { label: string; title: string; body: string }[]
    }
    loop: { eyebrow: string; heading: string; steps: PublicItem[] }
    finding: { eyebrow: string; heading: string; items: PublicItem[] }
    trust: { eyebrow: string; heading: string; body: string }
  }
  localSetup: {
    eyebrow: string
    metaTitle: string
    description: string
    heading: string
    intro: string
    sections: { heading: string; paragraphs?: string[]; list?: string[]; code?: string }[]
  }
  pricing: {
    eyebrow: string
    metaTitle: string
    heading: string
    intro: string
    section: { eyebrow: string; heading: string; body: string }
    expectations: { eyebrow: string; heading: string; items: string[] }
    status: { eyebrow: string; heading: string; body: string }
  }
  plans: {
    id: 'free' | 'improve' | 'partner'
    name: string
    priceUsdMonthly: number
    priceGbp: number
    billingLabel: string
    tagline: string
    inclusions: string[]
  }[]
  legal: {
    lastUpdated: string
    terms: PublicLegalPage
    privacy: PublicLegalPage
    contact: Omit<PublicLegalPage, 'sections'> & {
      form: {
        sectionTitle: string
        nameLabel: string
        namePlaceholder: string
        emailLabel: string
        emailPlaceholder: string
        messageLabel: string
        messagePlaceholder: string
        button: string
        sending: string
        sent: string
        sentNote: PublicSegment[]
      }
      sections: PublicSection[]
    }
  }
  notFound: {
    eyebrow: string
    metaTitle: string
    description: string
    heading: string
    cardEyebrow: string
    cardHeading: string
    cardBody: string
    links: { href: string; label: string }[]
  }
}

export declare const publicContent: PublicContent
