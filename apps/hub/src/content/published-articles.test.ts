import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadPublishedArticles, PUBLISHED_ARTICLES } from './published-articles';

const ARTICLE = {
  slug: 'courir-apres-une-mauvaise-nuit',
  title: 'Courir après une mauvaise nuit : garder ou alléger la séance ?',
  metaTitle: 'Courir après une mauvaise nuit : que faire ?',
  metaDescription:
    'Une nuit courte ne condamne pas ta séance. Voici comment décider de la garder, de l’alléger ou de la décaler.',
  directAnswer:
    'Après une seule mauvaise nuit, une séance facile reste possible et souvent utile. Une séance dure se décale ou s’allège si ta fréquence cardiaque au repos est haute.',
  body: `### Une nuit ne fait pas une semaine\n\n${'Le corps tolère une nuit courte. '.repeat(12)}`,
  faq: [],
  sources: [],
  publishedAt: '2026-12-09',
  updatedAt: '2026-12-09',
};

function folderWith(files: Record<string, unknown>): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'articles-'));
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(path.join(dir, name), JSON.stringify(content));
  }
  return dir;
}

describe('the published articles', () => {
  it('all pass the schema in the repository today', () => {
    expect(PUBLISHED_ARTICLES.every((article) => article.slug.length > 0)).toBe(true);
  });

  it('loads a valid article and ignores other files', () => {
    const dir = folderWith({ [`${ARTICLE.slug}.json`]: ARTICLE, '.gitkeep': '' });
    expect(loadPublishedArticles(dir).map((a) => a.slug)).toEqual([ARTICLE.slug]);
  });

  it('stops the build on an invalid file, a wrong file name or a guide slug', () => {
    expect(() =>
      loadPublishedArticles(folderWith({ 'x.json': { ...ARTICLE, slug: 'x', title: '' } })),
    ).toThrow(/title/);
    expect(() => loadPublishedArticles(folderWith({ 'other.json': ARTICLE }))).toThrow(/slug/);
    const guide = 'statut-garmin-non-productif-que-faire';
    expect(() =>
      loadPublishedArticles(folderWith({ [`${guide}.json`]: { ...ARTICLE, slug: guide } })),
    ).toThrow(/guide/);
  });

  it('is empty when the folder is missing', () => {
    expect(loadPublishedArticles('/no/such/folder')).toEqual([]);
  });
});
