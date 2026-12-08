import {
  LANDING_FAQ,
  LANDING_LINKS,
  PRO_MONTHLY_EUR,
  PRO_YEARLY_EUR,
} from '@sharpit/app/lib/landing/landing-copy';
import { ABOUT, ABOUT_PATH, ABOUT_PUBLISHER } from '@/content/about';
import { SITE_ORIGIN } from './site';

const offer = (name: string, price: number) => ({
  '@type': 'Offer',
  name,
  price: price.toFixed(2),
  priceCurrency: 'EUR',
});

/** One SharpIt entity for every page: the store listing and accounts tell it apart from namesakes. */
function organization() {
  return {
    '@type': 'Organization',
    '@id': `${SITE_ORIGIN}/#organization`,
    name: 'SharpIt',
    description: ABOUT.lead,
    url: SITE_ORIGIN,
    logo: `${SITE_ORIGIN}/icon.svg`,
    founder: { '@type': 'Person', name: ABOUT_PUBLISHER },
    sameAs: [LANDING_LINKS.download, LANDING_LINKS.instagram, LANDING_LINKS.x],
  };
}

/** The home page as schema.org entities: who publishes, what the app is and costs, and its FAQ. */
export function homeJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      organization(),
      {
        '@type': 'MobileApplication',
        name: 'SharpIt',
        url: SITE_ORIGIN,
        installUrl: LANDING_LINKS.download,
        sameAs: [LANDING_LINKS.download],
        operatingSystem: 'iOS',
        applicationCategory: 'HealthApplication',
        inLanguage: 'fr',
        description:
          'Coach d’endurance par IA pour le triathlon, la course, le vélo et la natation : un plan construit vers ta course, relu chaque matin et recalé quand une séance saute.',
        publisher: { '@id': `${SITE_ORIGIN}/#organization` },
        offers: [
          offer('Gratuit', 0),
          offer('SharpIt Pro, par mois', PRO_MONTHLY_EUR),
          offer('SharpIt Pro, par an', PRO_YEARLY_EUR),
        ],
      },
      {
        '@type': 'FAQPage',
        mainEntity: LANDING_FAQ.items.map((item) => ({
          '@type': 'Question',
          name: item.question,
          acceptedAnswer: { '@type': 'Answer', text: item.answer },
        })),
      },
    ],
  };
}

/** The about page: the same entity, said to be the page's subject. */
export function aboutJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      organization(),
      {
        '@type': 'AboutPage',
        url: `${SITE_ORIGIN}${ABOUT_PATH}`,
        name: ABOUT.metaTitle,
        inLanguage: 'fr',
        mainEntity: { '@id': `${SITE_ORIGIN}/#organization` },
      },
    ],
  };
}
