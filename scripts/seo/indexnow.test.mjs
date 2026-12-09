import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findKey, payload, recentUrls } from './indexnow.mjs';

const xml = `<urlset>
<url><loc>https://sharpit.app</loc><lastmod>2026-12-08</lastmod></url>
<url><loc>https://sharpit.app/old</loc><lastmod>2026-10-01</lastmod></url>
<url><loc>https://sharpit.app/terms</loc></url>
</urlset>`;

test('keeps only pages changed in the window, never undated ones', () => {
  assert.deepEqual(recentUrls(xml, new Date('2026-12-09T06:00:00Z'), 2), ['https://sharpit.app']);
});

test('finds the key file and points keyLocation at it', () => {
  const key = findKey(['robots.txt', '0123456789abcdef0123456789abcdef.txt']);
  assert.equal(key, '0123456789abcdef0123456789abcdef');
  assert.equal(payload(key, []).keyLocation, `https://sharpit.app/${key}.txt`);
  assert.throws(() => findKey(['robots.txt']));
});
