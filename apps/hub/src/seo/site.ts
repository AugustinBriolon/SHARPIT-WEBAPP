import { ABOUT, ABOUT_PATH } from '@/content/about';
import { AUTHOR, AUTHOR_PATH } from '@/content/author';
import { EN_PAGES } from '@/content/en/pages';
import { PUBLISHED_ARTICLES } from '@/content/published-articles';
import { COMPETITORS } from '@/content/seo-competitors';
import { GUIDES } from '@/content/seo-guides';
import { PILLARS } from '@/content/seo-pillars';
import { ROUNDUPS } from '@/content/seo-roundups';
import { latestDate, SITE_SECTIONS } from '@/content/site-sections';
import { TOOLS } from '@/content/seo-tools';
import { GLOSSARY } from '@/content/seo-glossary';
import { PLANS } from '@/content/seo-plans';
import { RACES } from '@/content/seo-races';
import {
  allArticles,
  articleHref,
  categoryHref,
  HELP_CATEGORIES,
  HELP_ROOT,
} from '@/help/help-center';

export const SITE_ORIGIN = 'https://sharpit.app';

/** Last real edit of the landing's copy, as YYYY-MM-DD. Bump it with the landing. */
export const HOME_UPDATED_AT = '2026-12-25';

/** The day each legal page's own « Dernière mise à jour » line names; site.test.ts holds the two together. */
export const LEGAL_UPDATED_AT = {
  '/privacy': '2026-12-14',
  '/privacy/en': '2026-12-14',
  '/terms': '2026-12-09',
} as const;

/** A public page and the date it last changed. */
export type PublicPage = { path: string; updatedAt: string };

/** Every public, indexable page of the apex. The sitemap is this list and nothing else. */
export function publicPages(): PublicPage[] {
  const guides = Object.values(GUIDES);
  const roundups = Object.values(ROUNDUPS);
  const competitors = Object.values(COMPETITORS);
  return [
    { path: '/', updatedAt: HOME_UPDATED_AT },
    ...Object.values(PILLARS).map((p) => ({ path: `/${p.slug}`, updatedAt: p.updatedAt })),
    { path: ABOUT_PATH, updatedAt: ABOUT.updatedAt },
    { path: AUTHOR_PATH, updatedAt: AUTHOR.updatedAt },
    { path: HELP_ROOT, updatedAt: latestDate(HELP_CATEGORIES.map((c) => c.updatedAt)) },
    ...HELP_CATEGORIES.map((c) => ({ path: categoryHref(c), updatedAt: c.updatedAt })),
    ...allArticles().map(({ category, article }) => ({
      path: articleHref(category, article),
      updatedAt: category.updatedAt,
    })),
    ...SITE_SECTIONS.map((section) => ({
      path: section.path,
      updatedAt: latestDate(section.items().map((item) => item.updatedAt)),
    })),
    ...Object.values(TOOLS).map((t) => ({ path: `/outils/${t.slug}`, updatedAt: t.updatedAt })),
    ...Object.values(GLOSSARY).map((t) => ({ path: `/lexique/${t.slug}`, updatedAt: t.updatedAt })),
    ...Object.values(PLANS).map((p) => ({ path: `/plans/${p.slug}`, updatedAt: p.updatedAt })),
    ...Object.values(RACES).map((r) => ({ path: `/courses/${r.slug}`, updatedAt: r.updatedAt })),
    ...guides.map((g) => ({ path: `/guides/${g.slug}`, updatedAt: g.updatedAt })),
    ...PUBLISHED_ARTICLES.map((a) => ({ path: `/guides/${a.slug}`, updatedAt: a.updatedAt })),
    ...roundups.map((r) => ({ path: `/comparatifs/${r.slug}`, updatedAt: r.updatedAt })),
    ...competitors.map((c) => ({ path: `/alternatives/${c.slug}`, updatedAt: c.updatedAt })),
    ...EN_PAGES.map((page) => ({ path: page.path, updatedAt: page.updatedAt })),
    ...Object.entries(LEGAL_UPDATED_AT).map(([path, updatedAt]) => ({ path, updatedAt })),
  ];
}

export function publicPaths(): string[] {
  return publicPages().map((page) => page.path);
}
