import { LANDING_FAQ } from '@sharpit/app/lib/landing/landing-copy';
import { ABOUT, ABOUT_PATH } from '@/content/about';
import { AUTHOR, AUTHOR_PATH } from '@/content/author';
import { author, breadcrumbList, faqPage, jsonLdGraph, mobileApplication } from './json-ld';
import { SITE_ORIGIN } from './site';

/** The home page as schema.org entities: who publishes, what the app is and costs, and its FAQ. */
export function homeJsonLd() {
  return jsonLdGraph(mobileApplication(), faqPage(LANDING_FAQ.items));
}

/** The about page: the same entity, said to be the page's subject. */
export function aboutJsonLd() {
  return jsonLdGraph(
    {
      '@type': 'AboutPage',
      url: `${SITE_ORIGIN}${ABOUT_PATH}`,
      name: ABOUT.metaTitle,
      inLanguage: 'fr',
      dateModified: ABOUT.updatedAt,
      mainEntity: { '@id': `${SITE_ORIGIN}/#organization` },
    },
    breadcrumbList([{ label: 'Accueil', href: '/' }, { label: 'À propos' }], ABOUT_PATH),
  );
}

export const AUTHOR_TRAIL = [
  { label: 'Accueil', href: '/' },
  { label: 'À propos', href: ABOUT_PATH },
  { label: 'Auteur' },
];

/** The author page: a profile whose subject is the person every article names. */
export function authorJsonLd() {
  return jsonLdGraph(
    {
      '@type': 'ProfilePage',
      url: `${SITE_ORIGIN}${AUTHOR_PATH}`,
      name: AUTHOR.metaTitle,
      inLanguage: 'fr',
      dateModified: AUTHOR.updatedAt,
      mainEntity: {
        ...author(),
        jobTitle: 'Fondateur de SharpIt',
        description: AUTHOR.lead,
        worksFor: { '@id': `${SITE_ORIGIN}/#organization` },
      },
    },
    breadcrumbList(AUTHOR_TRAIL, AUTHOR_PATH),
  );
}
