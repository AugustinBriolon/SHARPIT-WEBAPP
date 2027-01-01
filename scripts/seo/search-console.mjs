// Watches how Google indexes sharpit.app (ADR-257). Run daily by .github/workflows/search-console.yml.
// 1. submits the sitemap again when a page changed in the last two days;
// 2. asks the URL Inspection API what Google last read of every page (read-only, 2,000 a day);
// 3. writes the pages that are not indexed, or not read again since they changed.
// Google offers no API that requests indexing for such pages: the report names the ten to request
// by hand in Search Console. This repository is public, so the report carries no traffic figure.
import { appendFileSync, writeFileSync } from 'node:fs';
import { createSign } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { recentUrls } from './indexnow.mjs';

const PROPERTY = 'sc-domain:sharpit.app';
const SITEMAP = 'https://sharpit.app/sitemap.xml';
const API = 'https://searchconsole.googleapis.com';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/webmasters';
const DAY_MS = 86_400_000;
const PARALLEL = 8;
/** A page changed less than this many days ago is waiting, not late. */
export const LATE_AFTER_DAYS = 14;
const BY_HAND = 10;

const base64url = (value) => Buffer.from(value).toString('base64url');

/** The signed assertion a Google service account trades for an access token (RFC 7523). */
export function serviceAccountAssertion({ client_email, private_key }, nowSeconds) {
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64url(
    JSON.stringify({
      iss: client_email,
      scope: SCOPE,
      aud: TOKEN_URL,
      iat: nowSeconds,
      exp: nowSeconds + 3600,
    }),
  );
  const signature = createSign('RSA-SHA256')
    .update(`${header}.${claims}`)
    .sign(private_key, 'base64url');
  return `${header}.${claims}.${signature}`;
}

/** Each sitemap entry with the day its copy last changed. */
export function sitemapPages(xml) {
  return [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(([, entry]) => ({
    url: entry.match(/<loc>(.*?)<\/loc>/)[1],
    updatedAt: entry.match(/<lastmod>(.*?)<\/lastmod>/)?.[1]?.slice(0, 10) ?? null,
  }));
}

/**
 * Sorts inspected pages: `missing` is not in the index, `late` changed over two weeks ago and was
 * not read since, `waiting` changed more recently. A page read on the day it changed counts as read.
 */
export function classify(pages, today) {
  const limit = new Date(today.getTime() - LATE_AFTER_DAYS * DAY_MS).toISOString().slice(0, 10);
  const report = { missing: [], late: [], waiting: [], current: [] };
  for (const page of pages) {
    const unread = page.updatedAt && (!page.crawledAt || page.crawledAt < page.updatedAt);
    if (!page.indexed) report.missing.push(page);
    else if (!unread) report.current.push(page);
    else (page.updatedAt <= limit ? report.late : report.waiting).push(page);
  }
  return report;
}

/** The pages to request by hand: unread ones first by how often Google shows them, help last. */
export function requestByHand({ missing, late, waiting }, impressions) {
  const help = (url) => url.includes('/aide/');
  return [...missing, ...late, ...waiting]
    .sort(
      (a, b) =>
        help(a.url) - help(b.url) || (impressions.get(b.url) ?? 0) - (impressions.get(a.url) ?? 0),
    )
    .slice(0, BY_HAND);
}

const line = ({ url, updatedAt, crawledAt }) =>
  `- ${url} (changed ${updatedAt ?? 'unknown'}, read ${crawledAt ?? 'never'})`;
const list = (title, pages) =>
  pages.length ? `### ${title} (${pages.length})\n\n${pages.map(line).join('\n')}\n` : '';

export function toMarkdown(report, byHand, day) {
  const total = Object.values(report).reduce((sum, pages) => sum + pages.length, 0);
  return [
    `## Google indexing, ${day}\n`,
    `${total - report.missing.length} of ${total} pages indexed, ${report.late.length} late, ${report.waiting.length} waiting for a new read.\n`,
    list('Request by hand in Search Console', byHand),
    list('Not indexed', report.missing),
    list(`Changed over ${LATE_AFTER_DAYS} days ago, not read since`, report.late),
  ]
    .filter(Boolean)
    .join('\n');
}

async function call(token, url, init = {}) {
  const response = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`${init.method ?? 'GET'} ${new URL(url).pathname}: ${response.status}`);
  }
  const text = await response.text();
  return text ? JSON.parse(text) : {};
}

async function accessToken(account) {
  const assertion = serviceAccountAssertion(account, Math.floor(Date.now() / 1000));
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!response.ok) throw new Error(`Google refused the service account: ${response.status}`);
  return (await response.json()).access_token;
}

async function inspect(token, page) {
  const { inspectionResult } = await call(token, `${API}/v1/urlInspection/index:inspect`, {
    method: 'POST',
    body: JSON.stringify({ inspectionUrl: page.url, siteUrl: PROPERTY }),
  });
  const status = inspectionResult.indexStatusResult;
  return {
    ...page,
    indexed: status.verdict === 'PASS',
    crawledAt: status.lastCrawlTime?.slice(0, 10) ?? null,
  };
}

async function inspectAll(token, pages) {
  const done = [];
  for (let i = 0; i < pages.length; i += PARALLEL) {
    const batch = pages.slice(i, i + PARALLEL);
    done.push(...(await Promise.all(batch.map((page) => inspect(token, page)))));
  }
  return done;
}

async function impressionsByPage(token, today) {
  const day = (ago) => new Date(today.getTime() - ago * DAY_MS).toISOString().slice(0, 10);
  const { rows = [] } = await call(
    token,
    `${API}/webmasters/v3/sites/${encodeURIComponent(PROPERTY)}/searchAnalytics/query`,
    {
      method: 'POST',
      body: JSON.stringify({
        startDate: day(28),
        endDate: day(1),
        dimensions: ['page'],
        rowLimit: 1000,
      }),
    },
  );
  return new Map(rows.map((row) => [row.keys[0].replace(/\/$/, ''), row.impressions]));
}

async function main() {
  const key = process.env.GSC_SERVICE_ACCOUNT_KEY;
  if (!key) {
    console.log('::warning::GSC_SERVICE_ACCOUNT_KEY is not set: Google indexing is not watched.');
    return;
  }
  const today = new Date();
  const token = await accessToken(JSON.parse(key));
  const xml = await (await fetch(SITEMAP)).text();

  if (recentUrls(xml, today, 2).length > 0) {
    const site = encodeURIComponent(PROPERTY);
    await call(
      token,
      `${API}/webmasters/v3/sites/${site}/sitemaps/${encodeURIComponent(SITEMAP)}`,
      { method: 'PUT' },
    );
    console.log('Sitemap submitted again.');
  }

  const report = classify(await inspectAll(token, sitemapPages(xml)), today);
  const byHand = requestByHand(report, await impressionsByPage(token, today));
  const markdown = toMarkdown(report, byHand, today.toISOString().slice(0, 10));
  console.log(markdown);
  writeFileSync('search-console-report.md', markdown);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main();
}
