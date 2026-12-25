import { PUBLISHED_ARTICLES } from './published-articles';
import { COMPETITORS } from './seo-competitors';
import { GLOSSARY } from './seo-glossary';
import { PLANS } from './seo-plans';
import { RACES } from './seo-races';
import { GUIDES } from './seo-guides';
import { ROUNDUPS } from './seo-roundups';
import { TOOLS } from './seo-tools';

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
    path: '/plans',
    label: 'Plans',
    metaTitle: 'Plans d’entraînement gratuits : semi, 10 km, triathlon · SharpIt',
    metaDescription:
      'Des plans d’entraînement gratuits et détaillés semaine par semaine : semi-marathon, 10 km et triathlon M.',
    h1: 'Plans d’entraînement gratuits',
    lead: 'Des plans complets, semaine par semaine, à suivre tels quels ou à confier à SharpIt.',
    items: () =>
      Object.values(PLANS).map((p) => ({
        title: p.h1,
        description: p.metaDescription,
        href: `/plans/${p.slug}`,
        updatedAt: p.updatedAt,
      })),
  },
  {
    path: '/guides',
    label: 'Guides',
    metaTitle: 'Guides d’entraînement endurance · SharpIt',
    metaDescription:
      'Séance ratée, statut Garmin, fatigue : des réponses courtes et concrètes pour t’entraîner en course, vélo, natation et triathlon.',
    h1: 'Guides d’entraînement',
    lead: 'Des réponses concrètes aux questions qui reviennent quand on prépare une course.',
    items: () => [
      ...Object.values(GUIDES).map((g) => ({
        title: g.h1,
        description: g.metaDescription,
        href: `/guides/${g.slug}`,
        updatedAt: g.updatedAt,
      })),
      ...PUBLISHED_ARTICLES.map((a) => ({
        title: a.title,
        description: a.metaDescription,
        href: `/guides/${a.slug}`,
        updatedAt: a.updatedAt,
      })),
    ],
  },
  {
    path: '/courses',
    label: 'Courses',
    metaTitle: 'Préparer une course 2027 : dates, parcours, calendrier · SharpIt',
    metaDescription:
      'IRONMAN France Nice et IRONMAN 70.3 Nice 2027 : dates relevées sur le site de l’organisateur, parcours et calendrier de préparation.',
    h1: 'Préparer une course',
    lead: 'Les dates et les parcours relevés chez l’organisateur, et le calendrier de ta préparation.',
    items: () =>
      Object.values(RACES).map((r) => ({
        title: r.h1,
        description: r.metaDescription,
        href: `/courses/${r.slug}`,
        updatedAt: r.updatedAt,
      })),
  },
  {
    path: '/outils',
    label: 'Outils',
    metaTitle: 'Calculateurs d’entraînement gratuits : VMA, zones, temps de course · SharpIt',
    metaDescription:
      'Tes allures depuis ta VMA, tes zones cardiaques selon trois méthodes et tes temps de course estimés : des calculateurs gratuits, calcul détaillé et sources à l’appui.',
    h1: 'Outils d’entraînement',
    lead: 'Des calculateurs gratuits pour régler tes allures, tes zones et tes objectifs de course, avec les mêmes calculs que l’app.',
    items: () =>
      Object.values(TOOLS).map((t) => ({
        title: t.h1,
        description: t.metaDescription,
        href: `/outils/${t.slug}`,
        updatedAt: t.updatedAt,
      })),
  },
  {
    path: '/lexique',
    label: 'Lexique',
    metaTitle: 'Lexique de l’entraînement d’endurance : VMA, FTP, VFC… · SharpIt',
    metaDescription:
      'VMA, FTP, CSS, VFC, CTL, affûtage : les mots de l’entraînement en course, vélo, natation et triathlon, définis en une phrase.',
    h1: 'Lexique de l’entraînement',
    lead: 'Les mots de l’endurance, définis en une phrase puis expliqués.',
    items: () =>
      Object.values(GLOSSARY).map((t) => ({
        title: t.term,
        description: t.definition,
        href: `/lexique/${t.slug}`,
        updatedAt: t.updatedAt,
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
      'Runna, Campus Coach, TrainingPeaks, TriDot, Transition, Theron, Athletica, MOTTIV : ce que chacune fait bien, et ce que SharpIt fait autrement.',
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
  if (!section) {
    throw new Error(`no site section at ${path}`);
  }
  return section;
}

export const latestDate = (dates: string[]) => dates.reduce((a, b) => (a > b ? a : b));
