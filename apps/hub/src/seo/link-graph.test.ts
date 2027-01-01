import { describe, expect, it } from 'vitest';
import { LANDING_FOOTER_LINKS } from '@sharpit/app/lib/landing/landing-copy';
import { ABOUT_PATH } from '@/content/about';
import { AUTHOR_PATH } from '@/content/author';
import { EN_PAGES, EN_PILLARS } from '@/content/en/pages';
import { guideLinks } from '@/content/published-articles';
import { PILLARS, type PillarData } from '@/content/seo-pillars';
import { RECENT_ON_HOME } from '@/components/seo/recent-pages';
import { recentPages, SITE_SECTIONS } from '@/content/site-sections';
import { articleHref, categoryHref, HELP_CATEGORIES, HELP_ROOT } from '@/help/help-center';
import { LEGAL_TRANSLATIONS } from '@/legal/load-legal-page';
import { publicPaths } from './site';

// The templates whose date line names the author (SeoUpdated's byline).
const BYLINED = /^\/(guides|lexique|outils|plans|courses|comparatifs|alternatives)\//;

/** A pillar's related links, its guides and the author in its date line. */
function pillarLinks(pillar: PillarData): string[] {
  return [
    ...pillar.related.map((link) => link.href),
    ...guideLinks(pillar.guides ?? []).map((link) => link.href),
    AUTHOR_PATH,
  ];
}

/** The links each page renders, as the components draw them: the footer is on every page. */
function linksFrom(path: string): string[] {
  if (path === '/en' || path.startsWith('/en/')) {
    const pillar = Object.values(EN_PILLARS).find((p) => `/en/${p.slug}` === path);
    return [
      ...EN_PAGES.map((page) => page.path),
      '/privacy/en',
      '/',
      ...(pillar?.related ?? []).map((l) => l.href),
    ];
  }
  const footer = [
    '/en',
    ...LANDING_FOOTER_LINKS.map((link) => link.href),
    ...Object.values(PILLARS).map((pillar) => `/${pillar.slug}`),
    ...SITE_SECTIONS.map((section) => section.path),
  ];
  const section = SITE_SECTIONS.find((s) => s.path === path);
  const pillar = Object.values(PILLARS).find((p) => `/${p.slug}` === path);
  const category = HELP_CATEGORIES.find((c) => categoryHref(c) === path);
  return [
    ...footer,
    ...(path === '/' ? recentPages(RECENT_ON_HOME).map((item) => item.href) : []),
    ...(section ? section.items().map((item) => item.href) : []),
    ...(pillar ? pillarLinks(pillar) : []),
    ...(path === HELP_ROOT ? HELP_CATEGORIES.map(categoryHref) : []),
    ...(path === '/privacy' ? [LEGAL_TRANSLATIONS.privacy?.href ?? ''] : []),
    ...(category ? category.articles.map((a) => articleHref(category, a)) : []),
    ...(BYLINED.test(path) || path === ABOUT_PATH ? [AUTHOR_PATH] : []),
  ];
}

describe('the apex link graph', () => {
  it('reaches every public page within three clicks of the home page', () => {
    const depth = new Map([['/', 0]]);
    const queue = ['/'];
    while (queue.length) {
      const from = queue.shift() as string;
      for (const to of linksFrom(from)) {
        if (!depth.has(to)) {
          depth.set(to, (depth.get(from) ?? 0) + 1);
          queue.push(to);
        }
      }
    }
    const tooDeep = publicPaths().filter((path) => (depth.get(path) ?? Infinity) > 3);
    expect(tooDeep).toEqual([]);
  });
});
