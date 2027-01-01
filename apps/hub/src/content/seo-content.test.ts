import { describe, expect, it } from 'vitest';
import { LANDING_GATE_RULE_COUNT } from '@sharpit/app/lib/landing/landing-copy';
import { ABOUT } from './about';
import { COMPETITORS } from './seo-competitors';
import { publicPaths } from '@/seo/site';
import { GUIDES } from './seo-guides';
import { guideLinks, PUBLISHED_ARTICLES } from './published-articles';
import { recentPages } from './site-sections';
import { PILLARS, WATCH_ANSWER } from './seo-pillars';
import { TOOLS } from './seo-tools';
import { GLOSSARY } from './seo-glossary';
import { PLANS } from './seo-plans';
import { RACES } from './seo-races';
import { frenchDay, raceMilestones } from '@/tools/race-calendar';
import { EN_ABOUT, EN_COMPETITORS, EN_PILLARS, EN_ROUNDUP, EN_RUNNING_ROUNDUP } from './en/pages';
import { ROUNDUPS } from './seo-roundups';

const copy = JSON.stringify([
  ABOUT,
  COMPETITORS,
  GUIDES,
  ROUNDUPS,
  PILLARS,
  TOOLS,
  GLOSSARY,
  PLANS,
]);

describe('the SEO pages copy', () => {
  it('speaks tu, like the landing, the app and the help', () => {
    expect(copy).not.toMatch(/\b(vous|votre|vos)\b/i);
  });

  it('keeps the product facts the landing states', () => {
    expect(copy).toContain(`${LANDING_GATE_RULE_COUNT} règles`);
    expect(copy).not.toMatch(/\b13 règles|Augmenter|à 7h|Bi-directionnelle/);
  });

  it('says iPad and the free monthly week wherever it says the platform and the price', () => {
    const english = JSON.stringify([
      EN_ABOUT,
      EN_PILLARS,
      EN_COMPETITORS,
      EN_ROUNDUP,
      EN_RUNNING_ROUNDUP,
    ]);
    expect(copy).not.toMatch(/iPhone seulement|iPhone, et un carnet web/);
    expect(english).not.toMatch(/iPhone only|iPhone, plus a web/);
    for (const page of [ABOUT, ...Object.values(PILLARS)]) {
      expect(JSON.stringify(page)).toContain('une semaine écrite par le coach tous les 30 jours');
    }
    for (const page of [EN_ABOUT, ...Object.values(EN_PILLARS)]) {
      expect(JSON.stringify(page)).toContain('one week written by the coach every 30 days');
    }
  });

  it('asks no watch, and promises the morning reading from sources that send nights only', () => {
    const watch = [WATCH_ANSWER, EN_PILLARS['triathlon-coach'].faq[1].answer].join(' ');
    expect(watch).not.toContain('Withings');
    expect(watch).toContain('à la main');
    expect(watch).toContain('by hand');
  });

  it('compares the apps answer engines name, in both languages', () => {
    for (const name of ['Transition', 'Theron', 'Athletica', 'MOTTIV']) {
      const slug = name.toLowerCase();
      expect(COMPETITORS[slug].name).toBe(name);
      expect(EN_COMPETITORS[slug].frPath).toBe(`/alternatives/${slug}`);
      for (const roundup of [ROUNDUPS['meilleures-applications-coach-triathlon-ia'], EN_ROUNDUP]) {
        expect(roundup.apps.map((app) => app.name)).toContain(name);
      }
    }
    for (const roundup of [...Object.values(ROUNDUPS), EN_ROUNDUP, EN_RUNNING_ROUNDUP]) {
      expect(roundup.apps.map((app) => app.rank)).toEqual(roundup.apps.map((_, i) => i + 1));
      expect(roundup.h1).toContain(String(roundup.apps.length));
    }
  });

  it('carries no em dash, invented figure or disparaging word', () => {
    expect(copy).not.toMatch(/—|< 2 %|95 %|10 à 20 fois|30 %|catastrophique|punitive|boîte noire/i);
    expect(copy).not.toMatch(/indépendant|honnête|rebutant|sans blesser|protège votre corps/i);
  });

  it('links pillars and terms only to public pages', () => {
    const links = [
      ...Object.values(PILLARS),
      ...Object.values(GLOSSARY),
      ...Object.values(PLANS),
      ...Object.values(RACES),
    ].flatMap((page) => page.related.map((l) => l.href));
    expect(links.filter((href) => !publicPaths().includes(href))).toEqual([]);
  });

  it('links every guide, article and long term only to public pages', () => {
    const markdown = JSON.stringify([PUBLISHED_ARTICLES, GLOSSARY]);
    const inText = [...markdown.matchAll(/\]\((\/[^)#]*)\)/g)].map(([, href]) => href);
    const listed = Object.values(GUIDES).flatMap((guide) => guide.related ?? []);
    const hrefs = [...inText, ...listed.map((link) => link.href)];
    expect(hrefs.length).toBeGreaterThan(50);
    expect(hrefs.filter((href) => !publicPaths().includes(href))).toEqual([]);
  });

  it('lists each recent page once, newest first', () => {
    const recent = recentPages(6);
    expect(new Set(recent.map((page) => page.href)).size).toBe(6);
    const dates = recent.map((page) => page.updatedAt);
    expect(dates).toEqual([...dates].sort().reverse());
    const sections = recent.map((page) => page.href.split('/')[1]);
    for (const section of sections) {
      expect(sections.filter((s) => s === section).length, section).toBeLessThanOrEqual(3);
    }
  });

  it('points each sport pillar to guides that exist and are public', () => {
    for (const pillar of Object.values(PILLARS)) {
      const hrefs = guideLinks(pillar.guides ?? []).map((link) => link.href);
      expect(hrefs.length, pillar.slug).toBeGreaterThan(0);
      expect(hrefs.filter((href) => !publicPaths().includes(href))).toEqual([]);
    }
    expect(() => guideLinks(['no-such-guide'])).toThrow('no-such-guide');
  });

  it('gives plans a lighter fourth week and at most four quality sessions a week', () => {
    for (const plan of Object.values(PLANS)) {
      expect(plan.weeks[3].focus, plan.slug).toBe('Semaine légère');
      for (const week of plan.weeks) {
        const hard = week.sessions.filter((s) => /VMA|seuil|A10|AS\b|CSS|allure course/.test(s));
        expect(hard.length, `${plan.slug} ${week.focus}`).toBeLessThanOrEqual(4);
      }
    }
  });

  it('says the English pages in the app’s own words and keeps their facts', () => {
    const english = JSON.stringify([
      EN_ABOUT,
      EN_PILLARS,
      EN_COMPETITORS,
      EN_ROUNDUP,
      EN_RUNNING_ROUNDUP,
    ]);
    expect(english).not.toMatch(/—/);
    expect(english).toContain(`${LANDING_GATE_RULE_COUNT} fixed rules`);
    expect(english).toContain('Catch up on my week');
    expect(english).not.toMatch(/\b(Rattraper|séance|Accueil)\b/);
  });

  it('says the same preparation dates in race copy as the calendar computes', () => {
    for (const race of Object.values(RACES)) {
      const { start, lastLongSession, taper } = raceMilestones(race.raceDay, race.buildWeeks);
      const copy = `${race.directAnswer} ${race.faq.map((item) => item.answer).join(' ')}`;
      for (const day of [start, lastLongSession, taper]) {
        const [d, month] = frenchDay(day).split(' ');
        expect(copy, `${race.slug} ${day}`).toContain(`${d} ${month}`);
      }
      expect(copy).toContain(frenchDay(race.raceDay));
    }
  });
});
