import { describe, expect, it } from 'vitest';
import { articleRepoPath, checkPublishedArticle } from './published-article';

const VALID_ARTICLE = {
  slug: 'courir-apres-une-mauvaise-nuit',
  title: 'Courir après une mauvaise nuit : garder ou alléger la séance ?',
  metaTitle: 'Courir après une mauvaise nuit : que faire ?',
  metaDescription:
    'Une nuit courte ne condamne pas ta séance. Voici comment décider de la garder, de l’alléger ou de la décaler.',
  directAnswer:
    'Après une seule mauvaise nuit, une séance facile reste possible et souvent utile. Une séance dure se décale ou s’allège si ta fréquence cardiaque au repos est haute.',
  body: `### Une nuit ne fait pas une semaine\n\n${'Le corps tolère une nuit courte. '.repeat(12)}`,
  faq: [{ question: 'Et après deux nuits ?', answer: 'Allège franchement la séance du jour.' }],
  sources: [{ label: 'Étude sommeil et performance', href: 'https://example.org/etude' }],
  publishedAt: '2026-12-09',
  updatedAt: '2026-12-09',
};

describe('a published article', () => {
  it('accepts a complete article', () => {
    expect(checkPublishedArticle(VALID_ARTICLE)).toMatchObject({ ok: true });
  });

  it('names each problem so the writer can fix it', () => {
    const check = checkPublishedArticle({
      ...VALID_ARTICLE,
      slug: 'Pas Un Slug',
      body: `## Titre trop haut\n\n${'x'.repeat(400)}`,
      directAnswer: `${'Une réponse — '.repeat(10)}`,
      sources: [{ label: 'Lien', href: 'http://example.org' }],
    });
    expect(check.ok).toBe(false);
    const errors = check.ok ? [] : check.errors.join('\n');
    expect(errors).toMatch(/slug:/);
    expect(errors).toMatch(/body: use ### headings/);
    expect(errors).toMatch(/directAnswer: no em dash/);
    expect(errors).toMatch(/sources\.0\.href/);
  });

  it('refuses an update dated before the first publication', () => {
    const check = checkPublishedArticle({ ...VALID_ARTICLE, updatedAt: '2026-12-01' });
    expect(check).toEqual({ ok: false, errors: ['updatedAt: before publishedAt'] });
  });

  it('lives under the hub content folder', () => {
    expect(articleRepoPath('x')).toBe('apps/hub/content/articles/x.json');
  });
});
