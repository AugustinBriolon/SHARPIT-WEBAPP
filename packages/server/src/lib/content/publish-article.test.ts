import { createHmac } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@sharpit/server/handlers/content/articles/handler';
import {
  articleFileContent,
  publishArticleToGitHub,
  verifyArticleSignature,
} from './publish-article';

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

const sign = (body: string, secret = 's3cret') =>
  `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;

function github(existing: string | null) {
  return vi.fn(async (_url: string, init?: RequestInit) => {
    if (!init?.method) {
      return existing === null
        ? new Response('{}', { status: 404 })
        : Response.json({ sha: 'abc', content: Buffer.from(existing).toString('base64') });
    }
    return Response.json({ content: {} }, { status: existing === null ? 201 : 200 });
  });
}

describe('the article signature', () => {
  it('accepts the body signed with the secret, and nothing else', () => {
    expect(verifyArticleSignature('{}', sign('{}'), 's3cret')).toBe(true);
    expect(verifyArticleSignature('{ }', sign('{}'), 's3cret')).toBe(false);
    expect(verifyArticleSignature('{}', sign('{}', 'other'), 's3cret')).toBe(false);
    expect(verifyArticleSignature('{}', null, 's3cret')).toBe(false);
  });
});

describe('publishing to GitHub', () => {
  it('creates a new file on main', async () => {
    const fetchImpl = github(null);
    const outcome = await publishArticleToGitHub(ARTICLE, 'token', fetchImpl);
    expect(outcome).toEqual({
      status: 'created',
      path: 'apps/hub/content/articles/courir-apres-une-mauvaise-nuit.json',
    });
    const put = JSON.parse(String(fetchImpl.mock.calls[1][1]?.body));
    expect(put).toMatchObject({ branch: 'main', message: expect.stringContaining('publish') });
    expect(put.sha).toBeUndefined();
  });

  it('updates with the file sha, and commits nothing when the content is the same', async () => {
    const changed = github('{"old":true}\n');
    expect((await publishArticleToGitHub(ARTICLE, 'token', changed)).status).toBe('updated');
    expect(JSON.parse(String(changed.mock.calls[1][1]?.body)).sha).toBe('abc');

    const same = github(articleFileContent(ARTICLE));
    expect((await publishArticleToGitHub(ARTICLE, 'token', same)).status).toBe('unchanged');
    expect(same).toHaveBeenCalledTimes(1);
  });
});

describe('the webhook route', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const post = (body: string, signature: string | null) =>
    POST(
      new Request('https://api.sharpit.app/api/content/articles', {
        method: 'POST',
        body,
        headers: signature ? { 'x-sharpit-signature': signature } : {},
      }),
    );

  it('fails closed without its secrets', async () => {
    vi.stubEnv('ARTICLE_WEBHOOK_SECRET', '');
    expect((await post('{}', sign('{}'))).status).toBe(503);
  });

  it('refuses a bad signature, then an invalid article, then publishes a good one', async () => {
    vi.stubEnv('ARTICLE_WEBHOOK_SECRET', 's3cret');
    vi.stubEnv('GITHUB_CONTENT_TOKEN', 'token');
    vi.stubGlobal('fetch', github(null));

    expect((await post('{}', sign('{}', 'wrong'))).status).toBe(401);

    const invalid = JSON.stringify({ ...ARTICLE, slug: 'Bad Slug' });
    const refused = await post(invalid, sign(invalid));
    expect(refused.status).toBe(422);
    expect((await refused.json()).details.join()).toMatch(/slug/);

    const valid = JSON.stringify(ARTICLE);
    const created = await post(valid, sign(valid));
    expect(created.status).toBe(201);
    expect(await created.json()).toMatchObject({
      status: 'created',
      url: 'https://sharpit.app/guides/courir-apres-une-mauvaise-nuit',
    });
  });
});
