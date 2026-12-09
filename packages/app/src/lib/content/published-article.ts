import { z } from 'zod';

/**
 * An editorial article published to sharpit.app/guides through the publishing webhook
 * (api `POST /api/content/articles`), stored as `apps/hub/content/articles/<slug>.json`.
 * The same schema guards the webhook and the hub's build, so a file the hub cannot render is
 * refused before it reaches the repository.
 */
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// The landing, the help and the SEO pages carry no em dash; neither do articles.
const noEmDash = (text: string) => !text.includes('—');
const prose = (min: number, max: number) =>
  z.string().trim().min(min).max(max).refine(noEmDash, 'no em dash');

export const publishedArticleSchema = z.object({
  slug: z.string().regex(SLUG, 'lowercase words joined by hyphens').max(80),
  title: prose(10, 120),
  metaTitle: prose(10, 70),
  metaDescription: prose(50, 170),
  directAnswer: prose(100, 900),
  body: prose(300, 30_000).refine(
    (text) => !/^#{1,2}\s/m.test(text),
    'use ### headings, never # or ##',
  ),
  faq: z.array(z.object({ question: prose(5, 200), answer: prose(10, 800) })).max(10),
  sources: z
    .array(z.object({ label: prose(3, 200), href: z.url({ protocol: /^https$/ }) }))
    .max(20),
  publishedAt: z.string().regex(ISO_DAY),
  updatedAt: z.string().regex(ISO_DAY),
});

export type PublishedArticle = z.infer<typeof publishedArticleSchema>;

export type ArticleCheck =
  { ok: true; article: PublishedArticle } | { ok: false; errors: string[] };

/** Validates an article, with errors a writer can act on (« body: use ### headings… »). */
export function checkPublishedArticle(input: unknown): ArticleCheck {
  const parsed = publishedArticleSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map(
        (issue) => `${issue.path.join('.') || 'article'}: ${issue.message}`,
      ),
    };
  }
  const article = parsed.data;
  if (article.updatedAt < article.publishedAt) {
    return { ok: false, errors: ['updatedAt: before publishedAt'] };
  }
  return { ok: true, article };
}

/** Where the hub keeps an article, relative to the repository root. */
export function articleRepoPath(slug: string): string {
  return `apps/hub/content/articles/${slug}.json`;
}
