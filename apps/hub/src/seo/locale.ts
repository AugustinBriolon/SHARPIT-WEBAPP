import { LANDING_HERO } from '@sharpit/app/lib/landing/landing-copy';

// shortcut: the one root layout keeps <html lang="fr">; English pages set lang="en" on their
// wrapper. Split the root layout per language if /en grows past a handful of pages.
export type Locale = 'fr' | 'en';

/**
 * The words the SEO templates draw around their content, per language. The English wording of
 * product actions is the app's own (Localizable.xcstrings): « Catch up on my week », « Key session ».
 */
export const SEO_UI = {
  fr: {
    home: 'Accueil',
    homeHref: '/',
    dateLocale: 'fr-FR',
    updated: 'Mis à jour le',
    by: 'Par',
    breadcrumb: 'Fil d’Ariane',
    summary: 'En résumé',
    punchline: 'La réponse SharpIt\u00a0: ',
    download: LANDING_HERO.download.label,
    downloadShort: 'Télécharger',
    signIn: LANDING_HERO.signIn.label,
    faqTitle: 'Questions fréquentes',
    ctaTitle: 'Prêt pour un plan qui se recale tout seul\u00a0?',
    ctaSubtitle:
      'Teste la démo sans inscription. Dans l’app : tes données gratuites, le coach avec SharpIt Pro.',
    ctaButton: 'Essayer la démo sans inscription',
    pillarHow: 'Comment SharpIt te coache',
    pillarCompare: 'Plan fixe ou plan qui se répare',
    situation: 'Situation',
    fixedPlan: 'Plan fixe',
    related: 'Pour aller plus loin',
    guides: 'Nos guides',
    altPros: (name: string) => `Ce que ${name} fait de bien`,
    altMatrix: (name: string) => `Tableau comparatif\u00a0: SharpIt vs ${name}`,
    altMatrixLead: (name: string) => `SharpIt et ${name}, fonction par fonction.`,
    feature: 'Fonctionnalité',
    advantage: 'Avantage',
    altCtaTitle: 'Ton plan, recalé chaque fois que la semaine déraille.',
    altCtaSubtitle: 'Teste la démo sans inscription : une semaine réelle, recalée sous tes yeux.',
    criteria: 'Nos critères de classement',
    ranking: 'Classement des applications',
    strengths: 'Points forts',
    limits: 'Limites',
    verdict: 'Verdict\u00a0: ',
    roundupDemo: 'Découvrir la démo SharpIt',
    roundupCtaTitle: 'Fais le test avec tes propres données.',
    roundupCtaSubtitle:
      'Apple Santé, Garmin ou Strava : tes données arrivent dès la connexion. Le plan et le coach viennent avec SharpIt Pro.',
    officialAccounts: 'Comptes officiels',
  },
  en: {
    home: 'Home',
    homeHref: '/en',
    dateLocale: 'en-GB',
    updated: 'Updated',
    by: 'By',
    breadcrumb: 'Breadcrumb',
    summary: 'In short',
    punchline: 'The SharpIt answer: ',
    download: 'Download on the App Store',
    downloadShort: 'Download',
    signIn: 'Sign in',
    faqTitle: 'Frequently asked questions',
    ctaTitle: 'Ready for a plan that repairs itself?',
    ctaSubtitle:
      'Try the demo without signing up. In the app: your data is free, the coach comes with SharpIt Pro.',
    ctaButton: 'Try the demo, no sign-up',
    pillarHow: 'How SharpIt coaches you',
    pillarCompare: 'A fixed plan, or one that repairs itself',
    situation: 'Situation',
    fixedPlan: 'Fixed plan',
    related: 'Read next',
    guides: 'Guides',
    altPros: (name: string) => `What ${name} does well`,
    altMatrix: (name: string) => `SharpIt vs ${name}, side by side`,
    altMatrixLead: (name: string) => `SharpIt and ${name}, feature by feature.`,
    feature: 'Feature',
    advantage: 'Advantage',
    altCtaTitle: 'Your plan, repaired every time the week goes off track.',
    altCtaSubtitle: 'Try the demo without signing up: a real week, repaired before your eyes.',
    criteria: 'How we ranked them',
    ranking: 'App ranking',
    strengths: 'Strengths',
    limits: 'Limits',
    verdict: 'Verdict: ',
    roundupDemo: 'See the SharpIt demo',
    roundupCtaTitle: 'Try it with your own data.',
    roundupCtaSubtitle:
      'Apple Health, Garmin or Strava: your data arrives as soon as you connect. The plan and the coach come with SharpIt Pro.',
    officialAccounts: 'Official accounts',
  },
} as const;

export type SeoUi = (typeof SEO_UI)[Locale];

/** « 1er janvier 2027 », « 1 January 2027 »: a page's ISO date in words. */
export function longDay(date: string, locale: Locale = 'fr'): string {
  const day = new Intl.DateTimeFormat(SEO_UI[locale].dateLocale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(date));
  return locale === 'fr' ? day.replace(/^1 /, '1er ') : day;
}
