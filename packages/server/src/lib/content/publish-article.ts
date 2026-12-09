import { createHmac } from 'node:crypto';
import { articleRepoPath, type PublishedArticle } from '@sharpit/app/lib/content/published-article';
import { timingSafeEqualString } from '@sharpit/server/lib/crypto/timing-safe-equal';

/** The repository the hub builds from; a push to its main branch deploys sharpit.app. */
export const CONTENT_REPO = 'AugustinBriolon/SHARPIT-WEBAPP';
const BRANCH = 'main';

/** `X-SharpIt-Signature: sha256=<hex HMAC-SHA256 of the raw body>`, compared in constant time. */
export function verifyArticleSignature(rawBody: string, header: string | null, secret: string) {
  const expected = `sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}`;
  return !!header && timingSafeEqualString(header, expected);
}

/** The file the hub reads: stable key order and a final newline, so re-sends diff to nothing. */
export function articleFileContent(article: PublishedArticle): string {
  return `${JSON.stringify(article, null, 2)}\n`;
}

export type PublishOutcome = { status: 'created' | 'updated' | 'unchanged'; path: string };

type GitHubFile = { sha: string; content: string };

/**
 * Commits the article to the content repository through GitHub's contents API. The push to
 * main runs CI, which builds the hub and refuses a file it cannot render; Deploy follows.
 */
export async function publishArticleToGitHub(
  article: PublishedArticle,
  token: string,
  fetchImpl: (url: string, init?: RequestInit) => Promise<Response> = fetch,
): Promise<PublishOutcome> {
  const path = articleRepoPath(article.slug);
  const url = `https://api.github.com/repos/${CONTENT_REPO}/contents/${path}`;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'sharpit-content-webhook',
  };
  const existing = await fetchImpl(`${url}?ref=${BRANCH}`, { headers });
  if (!existing.ok && existing.status !== 404) {
    throw new Error(`github read ${existing.status}`);
  }
  const current = existing.ok ? ((await existing.json()) as GitHubFile) : null;
  const content = articleFileContent(article);
  if (current && Buffer.from(current.content, 'base64').toString('utf8') === content) {
    return { status: 'unchanged', path };
  }
  const response = await fetchImpl(url, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      message: `feat(content): ${current ? 'update' : 'publish'} the ${article.slug} article`,
      content: Buffer.from(content, 'utf8').toString('base64'),
      branch: BRANCH,
      ...(current && { sha: current.sha }),
    }),
  });
  if (!response.ok) {
    throw new Error(`github write ${response.status}`);
  }
  return { status: current ? 'updated' : 'created', path };
}
