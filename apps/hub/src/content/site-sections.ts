import { COMPETITORS } from './seo-competitors';
import { GUIDES } from './seo-guides';
import { ROUNDUPS } from './seo-roundups';

export type SectionItem = { title: string; description: string; href: string; updatedAt: string };

export type SiteSection = {
  path: string;
  /** The footer's and the breadcrumb's word for it. */
  label: string;
  metaTitle: string;
  metaDescription: string;
  h1: string;
  lead: string;
  items: () => SectionItem[];
};

/** The editorial sections of the apex: each has an index page, a footer link and a crumb. */
export const SITE_SECTIONS: readonly SiteSection[] = [
  {
    path: '/guides',
    label: 'Guides',
    metaTitle: 'Guides d’entraînement endurance · SharpIt',
    metaDescription:
      'Séance ratée, statut Garmin, fatigue : des réponses courtes et concrètes pour t’entraîner en course, vélo, natation et triathlon.',
    h1: 'Guides d’entraînement',
    lead: 'Des réponses concrètes aux questions qui reviennent quand on prépare une course.',
    items: () =>
      Object.values(GUIDES).map((g) => ({
        title: g.h1,
        description: g.metaDescription,
        href: `/guides/${g.slug}`,
        updatedAt: g.updatedAt,
      })),
  },
  {
    path: '/comparatifs',
    label: 'Comparatifs',
    metaTitle: 'Comparatifs d’applications d’entraînement · SharpIt',
    metaDescription:
      'Les applications de coach triathlon et de plan running comparées, avec nos critères et les prix relevés sur leurs pages.',
    h1: 'Comparatifs',
    lead: 'Les applications d’entraînement comparées, critères et dates à l’appui.',
    items: () =>
      Object.values(ROUNDUPS).map((r) => ({
        title: r.h1,
        description: r.metaDescription,
        href: `/comparatifs/${r.slug}`,
        updatedAt: r.updatedAt,
      })),
  },
  {
    path: '/alternatives',
    label: 'Alternatives',
    metaTitle: 'Alternatives aux applications d’entraînement · SharpIt',
    metaDescription:
      'Runna, Campus Coach, TrainingPeaks, TriDot : ce que chacune fait bien, et ce que SharpIt fait autrement.',
    h1: 'Alternatives',
    lead: 'Ce que chaque application fait bien, et ce que SharpIt fait autrement.',
    items: () =>
      Object.values(COMPETITORS).map((c) => ({
        title: c.h1,
        description: c.metaDescription,
        href: `/alternatives/${c.slug}`,
        updatedAt: c.updatedAt,
      })),
  },
];

export function findSection(path: string): SiteSection {
  const section = SITE_SECTIONS.find((s) => s.path === path);
  if (!section) throw new Error(`no site section at ${path}`);
  return section;
}

export const latestDate = (dates: string[]) => dates.reduce((a, b) => (a > b ? a : b));
