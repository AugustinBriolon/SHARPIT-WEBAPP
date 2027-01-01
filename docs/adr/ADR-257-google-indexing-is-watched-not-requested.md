# ADR-257: Google indexing is watched, not requested

**Status:** Accepted
**Date:** 2027-01-01
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-187 (dated, structured SEO pages), ADR-188 (publishing webhook)

---

## Context

On 2027-01-01 Search Console showed 160 of the 163 sitemap pages indexed, but 93 of them had changed
since Google last read them. New pages were read within three days; edited pages waited for weeks.
The copy of several pages had also changed on 2026-12-30 without their `updatedAt`, so neither the
sitemap nor IndexNow announced it.

Google offers no way to request indexing for such pages by API: the Indexing API only takes job
postings and livestreams, and the sitemap ping was removed in 2023. An accurate `lastmod`, a
resubmitted sitemap and internal links are the signals left.

---

## Decision

1. `apps/hub/src/seo/copy-dates.json` records a fingerprint and the date of each page's words.
   `copy-dates.test.ts` fails when words change and the date does not, or when the ledger is stale.
   After bumping `updatedAt`, run
   `UPDATE_COPY_DATES=1 yarn workspace @sharpit/hub test copy-dates`.
   Articles may arrive through the webhook, which cannot refresh the ledger: they are checked
   against it when it knows them, and never required to match it.
2. `scripts/seo/search-console.mjs`, run daily, submits the sitemap when a page changed, inspects
   every page with the URL Inspection API (2,000 a day allowed) and sorts pages into missing, late
   (changed over 14 days ago, not read since), waiting and current.
3. On Mondays the report rewrites one GitHub issue, with the ten pages to request by hand. The
   repository is public, so it carries URLs and dates, never traffic.
4. The home page links the six pages that changed last.

The workflow needs the `GSC_SERVICE_ACCOUNT_KEY` repository secret: the JSON key of a Google Cloud
service account with full access to the `sc-domain:sharpit.app` property. Without it the job warns
and passes.

---

## Alternatives Considered

- **Calling the Indexing API anyway:** outside its terms for these pages, with a spam risk.
- **Dating pages from git at build:** Vercel clones shallow, so every page would get the deploy day
  (ADR-187).
- **Setting every `lastmod` to the deploy day:** Google stops trusting dates that are not accurate.

---

## Consequences

- A copy edit now takes one more command, and CI says which one.
- Indexing stays Google's choice: the report shortens the time to notice, not the wait itself.
