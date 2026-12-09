import { NextResponse } from 'next/server';
import { checkPublishedArticle } from '@sharpit/app/lib/content/published-article';
import {
  publishArticleToGitHub,
  verifyArticleSignature,
} from '@sharpit/server/lib/content/publish-article';

const MAX_BODY_BYTES = 200_000;
const SITE_ORIGIN = 'https://sharpit.app';

/**
 * The article publishing webhook (ADR-188): `POST https://api.sharpit.app/api/content/articles`
 * with an article as JSON, signed with `ARTICLE_WEBHOOK_SECRET`. A valid article is committed to
 * `apps/hub/content/articles/<slug>.json`; CI then Deploy put it live at sharpit.app/guides/<slug>.
 * Fails closed when either secret is missing.
 */
export async function POST(request: Request) {
  const secret = process.env.ARTICLE_WEBHOOK_SECRET;
  const token = process.env.GITHUB_CONTENT_TOKEN;
  if (!secret || !token) {
    return NextResponse.json({ error: 'publishing is not configured' }, { status: 503 });
  }
  const raw = await request.text();
  if (Buffer.byteLength(raw) > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'article too large' }, { status: 413 });
  }
  if (!verifyArticleSignature(raw, request.headers.get('x-sharpit-signature'), secret)) {
    return NextResponse.json({ error: 'invalid signature' }, { status: 401 });
  }
  let input: unknown;
  try {
    input = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: 'body is not JSON' }, { status: 400 });
  }
  const check = checkPublishedArticle(input);
  if (!check.ok) {
    return NextResponse.json({ error: 'invalid article', details: check.errors }, { status: 422 });
  }
  try {
    const outcome = await publishArticleToGitHub(check.article, token);
    return NextResponse.json(
      {
        ...outcome,
        url: `${SITE_ORIGIN}/guides/${check.article.slug}`,
        live: 'after the next deploy',
      },
      { status: outcome.status === 'created' ? 201 : 200 },
    );
  } catch (error) {
    console.error('[content-articles] publish failed', {
      slug: check.article.slug,
      message: error instanceof Error ? error.message : 'unknown',
    });
    return NextResponse.json({ error: 'publishing failed, retry later' }, { status: 502 });
  }
}
