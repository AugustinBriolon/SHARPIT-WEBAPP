import {
  LANDING_LINKS,
  PRO_MONTHLY_EUR,
  PRO_YEARLY_EUR,
} from '@sharpit/app/lib/landing/landing-copy';
import { ABOUT, ABOUT_PUBLISHER } from '@/content/about';
import { AUTHOR_PATH } from '@/content/author';
import { SITE_ORIGIN } from './site';

const ORGANIZATION_ID = `${SITE_ORIGIN}/#organization`;
const WEBSITE_ID = `${SITE_ORIGIN}/#website`;
const APP_ID = `${SITE_ORIGIN}/#app`;
const AUTHOR_ID = `${SITE_ORIGIN}${AUTHOR_PATH}#person`;

export type JsonLdNode = Record<string, unknown>;
export type JsonLdCrumb = { label: string; href?: string };
type Faq = readonly { question: string; answer: string }[];

const url = (path: string) => (path === '/' ? SITE_ORIGIN : `${SITE_ORIGIN}${path}`);

const offer = (name: string, price: number) => ({
  '@type': 'Offer',
  name,
  price: price.toFixed(2),
  priceCurrency: 'EUR',
});

/** The person who writes the guides; their page says who they are. */
export function author(): JsonLdNode {
  return { '@type': 'Person', '@id': AUTHOR_ID, name: ABOUT_PUBLISHER, url: url(AUTHOR_PATH) };
}

/** One SharpIt entity for every page: the store listing and accounts tell it apart from namesakes. */
export function organization(): JsonLdNode {
  return {
    '@type': 'Organization',
    '@id': ORGANIZATION_ID,
    name: 'SharpIt',
    description: ABOUT.lead,
    url: SITE_ORIGIN,
    logo: `${SITE_ORIGIN}/icon.svg`,
    founder: author(),
    sameAs: [LANDING_LINKS.download, LANDING_LINKS.instagram, LANDING_LINKS.x],
  };
}

function website(): JsonLdNode {
  return {
    '@type': 'WebSite',
    '@id': WEBSITE_ID,
    url: SITE_ORIGIN,
    name: 'SharpIt',
    inLanguage: 'fr',
    publisher: { '@id': ORGANIZATION_ID },
  };
}

/** The iPhone and iPad app, with its three real prices. */
export function mobileApplication(): JsonLdNode {
  return {
    '@type': 'MobileApplication',
    '@id': APP_ID,
    name: 'SharpIt',
    url: SITE_ORIGIN,
    installUrl: LANDING_LINKS.download,
    sameAs: [LANDING_LINKS.download],
    operatingSystem: 'iOS, iPadOS',
    applicationCategory: 'HealthApplication',
    inLanguage: ['fr', 'en'],
    description:
      'Coach d’endurance par IA pour le triathlon, la course, le vélo et la natation : un plan construit vers ta course, relu chaque matin et recalé quand une séance saute.',
    publisher: { '@id': ORGANIZATION_ID },
    offers: [
      offer('Gratuit', 0),
      offer('SharpIt Pro, par mois', PRO_MONTHLY_EUR),
      offer('SharpIt Pro, par an', PRO_YEARLY_EUR),
    ],
  };
}

/** The visible breadcrumb, said to engines. Crumbs without a page of their own are left out. */
export function breadcrumbList(trail: readonly JsonLdCrumb[], path: string): JsonLdNode {
  const linked = trail
    .map((crumb, i) => ({ ...crumb, href: i === trail.length - 1 ? path : crumb.href }))
    .filter((crumb): crumb is Required<JsonLdCrumb> => Boolean(crumb.href));
  return {
    '@type': 'BreadcrumbList',
    itemListElement: linked.map((crumb, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: crumb.label,
      item: url(crumb.href),
    })),
  };
}

type ArticleInput = {
  path: string;
  headline: string;
  description: string;
  updatedAt: string;
  inLanguage?: string;
};

/** An editorial page: its author, its publisher and the day its copy last changed. */
export function articleNode({
  path,
  headline,
  description,
  updatedAt,
  inLanguage = 'fr',
}: ArticleInput): JsonLdNode {
  return {
    '@type': 'Article',
    '@id': `${url(path)}#article`,
    url: url(path),
    mainEntityOfPage: url(path),
    headline,
    description,
    inLanguage,
    dateModified: updatedAt,
    author: author(),
    publisher: { '@id': ORGANIZATION_ID },
    about: { '@id': APP_ID },
  };
}

type SportsEventInput = {
  path: string;
  name: string;
  description: string;
  /** One-day race, YYYY-MM-DD: it starts and ends the same day. */
  raceDay: string;
  sport: string;
  city: string;
  country: string;
  officialUrl: string;
  organizer: { name: string; url: string };
};

/** A race a page is about: the facts its organiser publishes, and the page's own share image. */
export function sportsEventNode(event: SportsEventInput): JsonLdNode {
  return {
    '@type': 'SportsEvent',
    name: event.name,
    description: event.description,
    startDate: event.raceDay,
    endDate: event.raceDay,
    eventStatus: 'https://schema.org/EventScheduled',
    sport: event.sport,
    location: {
      '@type': 'Place',
      name: event.city,
      address: `${event.city}, ${event.country}`,
    },
    image: `${url(event.path)}/opengraph-image`,
    organizer: { '@type': 'Organization', ...event.organizer },
    url: event.officialUrl,
  };
}

export function faqPage(items: Faq): JsonLdNode {
  return {
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: { '@type': 'Answer', text: item.answer },
    })),
  };
}

/** Every page's graph opens with the same organisation and site, then says what the page is. */
export function jsonLdGraph(...nodes: JsonLdNode[]) {
  return { '@context': 'https://schema.org', '@graph': [organization(), website(), ...nodes] };
}
