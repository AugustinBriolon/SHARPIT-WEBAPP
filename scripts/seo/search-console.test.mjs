import assert from 'node:assert/strict';
import { createVerify, generateKeyPairSync } from 'node:crypto';
import { test } from 'node:test';
import {
  classify,
  requestByHand,
  serviceAccountAssertion,
  sitemapPages,
  toMarkdown,
} from './search-console.mjs';

const TODAY = new Date('2027-01-20T06:00:00Z');
const page = (path, updatedAt, crawledAt, indexed = true) => ({
  url: `https://sharpit.app${path}`,
  updatedAt,
  crawledAt,
  indexed,
});

test('reads every page and its date from the sitemap', () => {
  const xml = `<urlset><url><loc>https://sharpit.app</loc><lastmod>2026-12-08</lastmod></url>
<url><loc>https://sharpit.app/x</loc></url></urlset>`;
  assert.deepEqual(sitemapPages(xml), [
    { url: 'https://sharpit.app', updatedAt: '2026-12-08' },
    { url: 'https://sharpit.app/x', updatedAt: null },
  ]);
});

test('tells a late page from a waiting one, and a missing one from both', () => {
  const report = classify(
    [
      page('/late', '2026-12-25', '2026-12-10'),
      page('/waiting', '2027-01-15', '2027-01-01'),
      page('/same-day', '2027-01-15', '2027-01-15'),
      page('/never', '2027-01-15', null, false),
    ],
    TODAY,
  );
  const paths = (pages) => pages.map(({ url }) => new URL(url).pathname);
  assert.deepEqual(paths(report.late), ['/late']);
  assert.deepEqual(paths(report.waiting), ['/waiting']);
  assert.deepEqual(paths(report.current), ['/same-day']);
  assert.deepEqual(paths(report.missing), ['/never']);
});

test('asks for the most shown pages first, help pages last, ten at most', () => {
  const late = [
    page('/aide/a', '2026-12-01', null),
    ...Array.from({ length: 11 }, (_, i) => page(`/p${i}`, '2026-12-01', null)),
  ];
  const shown = new Map([
    ['https://sharpit.app/p7', 50],
    ['https://sharpit.app/aide/a', 900],
  ]);
  const chosen = requestByHand({ missing: [], late, waiting: [] }, shown);
  assert.equal(chosen.length, 10);
  assert.equal(chosen[0].url, 'https://sharpit.app/p7');
  assert.ok(chosen.every(({ url }) => !url.includes('/aide/')));
});

test('reports counts and dates, never traffic', () => {
  const report = classify([page('/late', '2026-12-25', '2026-12-10')], TODAY);
  const text = toMarkdown(report, report.late, '2027-01-20');
  assert.match(text, /1 of 1 pages indexed, 1 late/);
  assert.match(text, /changed 2026-12-25, read 2026-12-10/);
  assert.doesNotMatch(text, /impression|click/i);
});

test('signs an assertion Google can verify', () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const account = {
    client_email: 'robot@example.test',
    private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  };
  const [header, claims, signature] = serviceAccountAssertion(account, 1000).split('.');
  const verified = createVerify('RSA-SHA256')
    .update(`${header}.${claims}`)
    .verify(publicKey, signature, 'base64url');
  assert.ok(verified);
  assert.equal(JSON.parse(Buffer.from(claims, 'base64url')).exp, 4600);
});
