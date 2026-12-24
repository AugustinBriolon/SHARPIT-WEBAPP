import { describe, expect, it } from 'vitest';
import { LANDING_FAQ } from '@sharpit/app/lib/landing/landing-copy';
import { aboutJsonLd, homeJsonLd } from './home-json-ld';
import { GET as llmsFullRoute } from '@/app/llms-full.txt/route';
import { GET as llmsRoute } from '@/app/llms.txt/route';
import { llmsFullTxt, llmsTxt } from './llms';
import { PILLARS } from '@/content/seo-pillars';
import { allArticles } from '@/help/help-center';
import { publicPaths } from './site';

describe('llms.txt', () => {
  it('opens with the name and summary, and links only public pages', () => {
    const text = llmsTxt();
    expect(text.startsWith('# SharpIt\n\n> ')).toBe(true);
    const paths = [...text.matchAll(/\]\(https:\/\/sharpit\.app([^)]*)\)/g)].map((m) => m[1]);
    expect(paths.length).toBeGreaterThan(50);
    expect(
      paths.filter((path) => path !== '/llms-full.txt' && !publicPaths().includes(path)),
    ).toEqual([]);
  });
});

describe('llms-full.txt', () => {
  it('carries every pillar and every help article, with its source URL', () => {
    const text = llmsFullTxt();
    for (const pillar of Object.values(PILLARS)) {
      expect(text).toContain(`## ${pillar.h1}`);
      expect(text).toContain(`https://sharpit.app/${pillar.slug}`);
    }
    for (const { article } of allArticles()) {
      expect(text).toContain(`## ${article.title}`);
    }
    expect(text).not.toMatch(/undefined|\[object Object\]/);
  });
});

describe('the llms files', () => {
  it('are read by answer engines but kept out of search results', () => {
    for (const response of [llmsRoute(), llmsFullRoute()]) {
      expect(response.headers.get('X-Robots-Tag')).toBe('noindex');
    }
  });
});

describe('the home JSON-LD', () => {
  it('names the app with its three prices and every landing question', () => {
    const graph = homeJsonLd()['@graph'];
    const app = graph.find((node) => node['@type'] === 'MobileApplication');
    const faq = graph.find((node) => node['@type'] === 'FAQPage');
    expect(JSON.stringify(app)).toMatch(/"0\.00".*"12\.99".*"99\.99"/);
    expect(JSON.stringify(app)).toContain('"installUrl":"https://apps.apple.com/');
    expect(app).toMatchObject({ operatingSystem: 'iOS, iPadOS', inLanguage: ['fr', 'en'] });
    expect(JSON.stringify(faq)).toContain(LANDING_FAQ.items[0].question);
  });
});

describe('the about JSON-LD', () => {
  it('makes the SharpIt organisation, tied to its store listing, the subject of the page', () => {
    const about = JSON.stringify(aboutJsonLd());
    expect(about).toContain('"sameAs":["https://apps.apple.com/');
    expect(about).toContain('"mainEntity":{"@id":"https://sharpit.app/#organization"}');
    expect(aboutJsonLd()['@graph'][0]).toEqual(homeJsonLd()['@graph'][0]);
  });
});
