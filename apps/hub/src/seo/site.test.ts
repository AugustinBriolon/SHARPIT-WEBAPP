import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import robots, { NAMED_CRAWLERS } from '@/app/robots';
import sitemap from '@/app/sitemap';
import { EN_PAGES } from '@/content/en/pages';
import { LEGAL_UPDATED_AT, publicPaths } from './site';

describe('the apex sitemap', () => {
  it('lists each public page once, on the apex, without the handoff or sign-in', () => {
    const urls = sitemap().map((entry) => entry.url);
    expect(new Set(urls).size).toBe(urls.length);
    expect(urls).toContain('https://sharpit.app');
    expect(urls).toContain('https://sharpit.app/aide/sources/quelles-sources');
    expect(urls.every((url) => url.startsWith('https://sharpit.app'))).toBe(true);
    expect(urls.some((url) => /\/(connect|sign-in|sign-up)/.test(url))).toBe(false);
    expect(publicPaths().every((path) => path.startsWith('/'))).toBe(true);
  });

  it('points robots.txt at the sitemap and keeps crawlers out of the handoff', () => {
    const { rules, sitemap: location } = robots();
    expect(location).toBe('https://sharpit.app/sitemap.xml');
    expect(JSON.stringify(rules)).toContain('/connect/');
  });

  it('dates every content page with a real, past, ISO day', () => {
    const today = new Date().toISOString().slice(0, 10);
    const dated = sitemap().filter((entry) => entry.lastModified);
    expect(dated.length).toBeGreaterThan(50);
    for (const { url, lastModified } of dated) {
      expect(String(lastModified), url).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(String(lastModified) <= today, url).toBe(true);
    }
    expect(dated.length).toBe(sitemap().length);
  });

  it('dates each legal page as its own « Dernière mise à jour » line does', () => {
    const files = {
      '/privacy': ['PRIVACY_PAGE_FR_V0.md', 'fr-FR'],
      '/privacy/en': ['PRIVACY_PAGE_EN_V0.md', 'en-GB'],
      '/terms': ['TERMS_PAGE_FR_V0.md', 'fr-FR'],
    } as const;
    for (const [path, day] of Object.entries(LEGAL_UPDATED_AT)) {
      const [file, locale] = files[path as keyof typeof files];
      const written = new Date(day).toLocaleDateString(locale, {
        dateStyle: 'long',
        timeZone: 'UTC',
      });
      expect(readFileSync(`content/legal/${file}`, 'utf8'), path).toContain(`:** ${written}`);
    }
  });

  it('names the AI answer engines and lets them read the same pages as everyone', () => {
    const rules = [robots().rules].flat();
    const named = rules.find((rule) => [rule.userAgent].flat().includes('OAI-SearchBot'));
    expect([named?.userAgent].flat()).toEqual([...NAMED_CRAWLERS]);
    for (const bot of ['PerplexityBot', 'Claude-SearchBot', 'Googlebot', 'Bingbot']) {
      expect(NAMED_CRAWLERS).toContain(bot);
    }
    expect(named?.allow).toBe('/');
    expect(named?.disallow).toEqual(rules.find((rule) => rule.userAgent === '*')?.disallow);
  });
});

describe('the English pages', () => {
  it('pair each English page with a French page that exists, both ways in the sitemap', () => {
    const paths = publicPaths();
    for (const page of EN_PAGES) {
      expect(paths, page.frPath).toContain(page.frPath);
      expect(paths, page.path).toContain(page.path);
    }
    const english = sitemap().find(
      (entry) => entry.url === 'https://sharpit.app/en/triathlon-coach',
    );
    expect(english?.alternates?.languages).toEqual({
      fr: 'https://sharpit.app/coach-triathlon',
      en: 'https://sharpit.app/en/triathlon-coach',
      'x-default': 'https://sharpit.app/coach-triathlon',
    });
  });
});
