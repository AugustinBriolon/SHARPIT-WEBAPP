import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as LANDING_COPY from '@sharpit/app/lib/landing/landing-copy';
import { ABOUT, ABOUT_PATH } from '@/content/about';
import { AUTHOR, AUTHOR_PATH } from '@/content/author';
import {
  EN_ABOUT,
  EN_COMPETITORS,
  EN_MORNING,
  EN_PILLARS,
  EN_ROUNDUP,
  EN_RUNNING_ROUNDUP,
} from '@/content/en/pages';
import { PUBLISHED_ARTICLES } from '@/content/published-articles';
import { COMPETITORS } from '@/content/seo-competitors';
import { GLOSSARY } from '@/content/seo-glossary';
import { GUIDES } from '@/content/seo-guides';
import { PILLARS } from '@/content/seo-pillars';
import { PLANS } from '@/content/seo-plans';
import { RACES } from '@/content/seo-races';
import { ROUNDUPS } from '@/content/seo-roundups';
import { TOOLS } from '@/content/seo-tools';
import { SITE_SECTIONS } from '@/content/site-sections';
import { categoryHref, HELP_CATEGORIES } from '@/help/help-center';
import { copyHash, ledgerOf, undatedChanges, type CopyLedger, type DatedCopy } from './copy-dates';
import { HOME_UPDATED_AT, LEGAL_UPDATED_AT, publicPaths } from './site';

const LEDGER_FILE = path.join(process.cwd(), 'src/seo/copy-dates.json');
const today = new Date().toISOString().slice(0, 10);

const records = (prefix: string, all: Record<string, { slug: string; updatedAt: string }>) =>
  Object.values(all).map((copy) => ({
    path: `${prefix}/${copy.slug}`,
    updatedAt: copy.updatedAt,
    copy,
  }));

/** Pages written in this repository. A help category dates all its articles. */
const WRITTEN_HERE: DatedCopy[] = [
  { path: '/', updatedAt: HOME_UPDATED_AT, copy: LANDING_COPY },
  { path: ABOUT_PATH, updatedAt: ABOUT.updatedAt, copy: ABOUT },
  { path: AUTHOR_PATH, updatedAt: AUTHOR.updatedAt, copy: AUTHOR },
  { path: EN_ABOUT.path, updatedAt: EN_ABOUT.updatedAt, copy: EN_ABOUT },
  ...HELP_CATEGORIES.map((c) => ({ path: categoryHref(c), updatedAt: c.updatedAt, copy: c })),
  ...records('', PILLARS),
  ...records('/guides', GUIDES),
  ...records('/comparatifs', ROUNDUPS),
  ...records('/alternatives', COMPETITORS),
  ...records('/outils', TOOLS),
  ...records('/lexique', GLOSSARY),
  ...records('/plans', PLANS),
  ...records('/courses', RACES),
  ...records('/en', EN_PILLARS).map((page) =>
    page.path === '/en/morning-training-decision'
      ? { ...page, copy: [page.copy, EN_MORNING] }
      : page,
  ),
  ...records('/en', { a: EN_ROUNDUP, b: EN_RUNNING_ROUNDUP }),
  ...records('/en/alternatives', EN_COMPETITORS),
];

/** Articles may also arrive through the publishing webhook, which cannot refresh the ledger. */
const ARTICLES: DatedCopy[] = PUBLISHED_ARTICLES.map((copy) => ({
  path: `/guides/${copy.slug}`,
  updatedAt: copy.updatedAt,
  copy,
}));

const HOW_TO =
  'bump updatedAt to today on these pages, then run UPDATE_COPY_DATES=1 yarn workspace @sharpit/hub test copy-dates';

describe('the date of each public page', () => {
  const ledger = JSON.parse(readFileSync(LEDGER_FILE, 'utf8')) as CopyLedger;
  const pages = [...WRITTEN_HERE, ...ARTICLES];

  it('moves whenever the page’s words change', () => {
    expect(undatedChanges(pages, ledger, today), HOW_TO).toEqual([]);
  });

  it('is recorded with the words it stands for', () => {
    if (process.env.UPDATE_COPY_DATES) {
      writeFileSync(LEDGER_FILE, `${JSON.stringify(ledgerOf(pages), null, 2)}\n`);
      return;
    }
    const written = ledgerOf(WRITTEN_HERE);
    const stale = Object.keys(written).filter(
      (page) =>
        ledger[page]?.hash !== written[page].hash ||
        ledger[page].updatedAt !== written[page].updatedAt,
    );
    expect(stale, HOW_TO).toEqual([]);
  });

  it('is watched on every page but the ones dated from others', () => {
    const watched = new Set(pages.map((page) => page.path));
    const derived = [
      '/aide',
      ...SITE_SECTIONS.map((section) => section.path),
      ...Object.keys(LEGAL_UPDATED_AT),
    ];
    const unwatched = publicPaths().filter(
      (page) =>
        !watched.has(page) && !derived.includes(page) && !/^\/aide\/[^/]+\/[^/]+$/.test(page),
    );
    expect(unwatched).toEqual([]);
  });
});

describe('undatedChanges', () => {
  const ledger = { '/a': { updatedAt: '2026-12-25', hash: copyHash({ text: 'old' }) } };
  const page = (updatedAt: string, text: string) => ({
    path: '/a',
    updatedAt,
    copy: { text, updatedAt },
  });

  it('names a page whose words moved and whose date did not', () => {
    expect(undatedChanges([page('2026-12-25', 'new')], ledger, '2026-12-30')).toEqual(['/a']);
  });

  it('accepts a bumped date, unchanged words, a same-day edit and a new page', () => {
    expect(undatedChanges([page('2026-12-30', 'new')], ledger, '2026-12-30')).toEqual([]);
    expect(undatedChanges([page('2026-12-25', 'old')], ledger, '2026-12-30')).toEqual([]);
    expect(undatedChanges([page('2026-12-25', 'new')], ledger, '2026-12-25')).toEqual([]);
    expect(undatedChanges([page('2026-12-25', 'new')], {}, '2026-12-30')).toEqual([]);
  });
});
