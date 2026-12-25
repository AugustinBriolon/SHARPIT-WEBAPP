# ADR-187: The apex hub carries dated, structured SEO pages

**Status:** Accepted, amended 2026-12-25 (legal pages carry a date; a page for the morning decision)
**Date:** 2026-12-09
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-051 (apex hub), ADR-148 (landing skin), the SEO/GEO brief (`docs/aeo/brief-seo-geo.html`)

---

## Context

sharpit.app (`apps/hub`) is where search and answer engines learn what SharpIt is. The
2026-12-08 baseline (`docs/aeo/prompt-baseline.csv`) found SharpIt absent from every discovery
prompt (0/8 on Google AI Mode and ChatGPT) and engines repeating wrong facts: "beta", "free",
"17 rules". The hub had canonical URLs and home JSON-LD, but no dates anywhere, no share images,
JSON-LD only on some pages (one claiming a web app at a single free price), no page per sport,
and a help article that listed seventeen guardrails while the Gate runs eighteen rules.

Constraints: the hub builds with `cacheComponents` (no `dynamicParams`), deploys through Vercel
deploy hooks that return before the build ends, and copy must only claim what ships.

---

## Decision

1. Every content record (guide, comparison, alternative, pillar, help category, about) carries a
   real `updatedAt`, taken from its git history and bumped with its copy. It is shown under the
   title, written as sitemap `lastmod` and as `Article.dateModified`. Legal pages were left undated
   until the 2026-12-25 amendment below.
2. One builder, `apps/hub/src/seo/json-ld.ts`, makes every page's graph: the same `Organization`
   and `WebSite` first, then the page's `Article`, `BreadcrumbList`, `FAQPage`, `ItemList` or
   `MobileApplication`. `JsonLdScript` inlines it with `<` escaped.
3. Sport pillars (`/coach-triathlon`, `/coach-running`, `/coach-velo`) live at the root through
   one `(piliers)/[pilier]` segment fed by `content/seo-pillars.ts`; an unknown slug is
   `notFound()`.
4. Each public route has an `opengraph-image` drawing one ink card (`seo/og-image.tsx`) with the
   page's own title and summary.
5. `robots.ts` names search and AI crawlers (Google, Bing, Apple, OpenAI, Perplexity, Anthropic)
   with the same rules as `*`.
6. A daily workflow (`.github/workflows/indexnow.yml`) submits sitemap URLs whose `lastmod` is
   within two days to IndexNow, with the key file in `apps/hub/public/`.
7. Competitor pages state only what the competitor's own pages show, dated. A competitor whose
   site publishes nothing comparable (Humango, 2026-12-09) gets no page.

---

## Rationale

- Dates and one consistent entity graph are the freshness and disambiguation signals both
  search and answer engines use; the name "SharpIt" collides with unrelated services.
- Hand-kept dates beat build-time dates: Vercel clones shallow, so `git log` at build would
  stamp every page with the deploy day.
- A daily IndexNow run from the sitemap needs no knowledge of deploy timing; a ping right after
  the deploy hook would announce pages before they exist.
- Pillars at the root match the queries ("coach triathlon"); one segment and one data file keep
  them a template, like guides and alternatives.

---

## Alternatives Considered

### Alternative 1: MDX for editorial content

**Description:** Move guides and pillars to MDX files.

**Pros:** Long prose is easier to write; frontmatter carries dates.

**Cons:** Today's pages are structured templates (answer, blocks, table, FAQ) that typed TS
records fit better; a second content pipeline.

**Rejected because:** No long-form article exists yet. Revisit with the first long guide.

### Alternative 2: A separate `/faits` fact page and `/comparatifs/sharpit-vs-x` head-to-heads

**Description:** The brief's fact sheet and face-to-face URLs.

**Pros:** Exact-match URLs.

**Cons:** `/a-propos` already is the fact sheet engines read; a head-to-head duplicates the
`/alternatives/x` page and splits its signals.

**Rejected because:** Duplicate content. The facts moved into `/a-propos` instead.

### Alternative 3: Ping IndexNow from the deploy workflow

**Description:** Submit URLs right after triggering the hub's deploy hook.

**Pros:** Faster than a daily run.

**Cons:** The hook returns before the build; new URLs would 404 when Bing fetches them.

**Rejected because:** Timing cannot be guaranteed without polling Vercel.

---

## Consequences

### Positive

- Every indexable page has a date, a share card and a schema.org graph opening with the same
  entity; the sitemap gives 90+ real `lastmod` dates.
- The guardrail count is tied to the Gate by a test (`help-center.test.ts`), as the landing's is.
- Three pillar pages and two alternatives (TrainingPeaks, TriDot) target the brief's priority-1
  queries and sit in the footer of every page.

### Negative

- `updatedAt` must be bumped by hand with the copy; a forgotten bump leaves an old date (never
  a false recent one).
- Competitor prices go stale; each page says the date they were read.
- The root `[pilier]` segment renders any unknown single-segment path as a dynamic 404.

### Scientific debt created

- None.

---

## Review Criteria

- If editorial pages grow past ~20 long-form articles, revisit MDX.
- If Search Console shows sitemap dates ignored or pages crawled late after IndexNow, revisit
  the daily cadence.
- Re-read competitor pages every quarter, or when their pricing changes.

---

## Amendment, 2026-12-25

**What was observed.** On 24 December a web search limited to sharpit.app returned three pages, among
them `/terms` as it read during the beta. IndexNow submits only dated URLs, so a legal page could change
and never be announced. The 16 December copy change (18 to 20 rules) had not moved any page date either,
and IndexNow announced nothing after 17 December.

**What changes.**

1. Legal pages carry a date: `LEGAL_UPDATED_AT` in `apps/hub/src/seo/site.ts`, the day their own « Dernière
   mise à jour » line names. `site.test.ts` fails when the two differ. Every sitemap URL now has a `lastmod`.
2. The pillar template also serves a question rather than a sport: `/decision-du-matin` and
   `/en/morning-training-decision`. `navLabel` gives the footer its words. Answer engines sent that question
   to competitors, and no page of ours answered it.
3. Transition, Theron, Athletica and MOTTIV get an alternative page in both languages and enter the triathlon
   comparison: they are the apps ChatGPT recommended. English gains a running comparison.
4. A shared constant printed on many pages, such as the rule count, changes each of them: their dates move
   with it.

**Options considered.** Reading the legal date from the markdown at build time was rejected: the sitemap and
the link graph read a synchronous list, and a test keeps two values equal at less cost. Submitting undated
URLs every day was rejected: IndexNow asks for changed URLs only.
