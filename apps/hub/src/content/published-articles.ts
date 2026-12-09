import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import {
  checkPublishedArticle,
  type PublishedArticle,
} from '@sharpit/app/lib/content/published-article';
import { GUIDES } from './seo-guides';

const ARTICLES_DIR = path.join(process.cwd(), 'content/articles');

/**
 * The articles the publishing webhook committed (ADR-188), read once at build. A file that does
 * not pass the schema, or whose slug a hand-written guide already uses, stops the build: CI fails
 * before Deploy, and sharpit.app keeps its last good version.
 */
export function loadPublishedArticles(dir = ARTICLES_DIR): PublishedArticle[] {
  if (!existsSync(dir)) {
    return [];
  }
  return readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => {
      const check = checkPublishedArticle(JSON.parse(readFileSync(path.join(dir, name), 'utf8')));
      if (!check.ok) {
        throw new Error(`content/articles/${name}: ${check.errors.join('; ')}`);
      }
      if (`${check.article.slug}.json` !== name || GUIDES[check.article.slug]) {
        throw new Error(`content/articles/${name}: slug does not match its file or is a guide`);
      }
      return check.article;
    });
}

export const PUBLISHED_ARTICLES: readonly PublishedArticle[] = loadPublishedArticles();

export function findPublishedArticle(slug: string): PublishedArticle | undefined {
  return PUBLISHED_ARTICLES.find((article) => article.slug === slug);
}

/** A guide's title and URL, hand-written or published; an unknown slug fails the build. */
export function guideLinks(slugs: readonly string[]): { label: string; href: string }[] {
  return slugs.map((slug) => {
    const label = GUIDES[slug]?.h1 ?? findPublishedArticle(slug)?.title;
    if (!label) {
      throw new Error(`No guide or published article is called "${slug}"`);
    }
    return { label, href: `/guides/${slug}` };
  });
}
