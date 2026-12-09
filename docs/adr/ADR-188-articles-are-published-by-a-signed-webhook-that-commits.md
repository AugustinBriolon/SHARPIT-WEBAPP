# ADR-188: Articles are published by a signed webhook that commits to the repository

**Status:** Accepted
**Date:** 2026-12-09
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-187 (dated, structured SEO pages), ADR-048 (`api.` host), ADR-051 (apex hub)

---

## Context

The SEO/GEO brief (ticket 18) asks for a way to publish an article on sharpit.app without
opening the code: an editorial tool or a script sends the article, it goes live. The hub's
pages are statically built from typed content in the repository; it has no database and every
`/api/*` path on the apex redirects to `api.sharpit.app`. Content must stay reviewable,
versioned, and unable to break the site.

---

## Decision

Add `POST https://api.sharpit.app/api/content/articles`:

1. The caller signs the raw JSON body: `X-SharpIt-Signature: sha256=<HMAC-SHA256 hex>` with
   `ARTICLE_WEBHOOK_SECRET`. The route is self-authenticated (no Clerk Bearer) and fails closed
   (503) when its secrets are missing.
2. The body is checked against one schema shared with the hub
   (`@sharpit/app/lib/content/published-article`): slug, titles, direct answer, markdown body
   (`###` headings only), FAQ, https sources, ISO dates, no em dash. Errors come back as a 422
   list a writer can act on.
3. A valid article is committed to `apps/hub/content/articles/<slug>.json` on `main` through
   GitHub's contents API with `GITHUB_CONTENT_TOKEN`; an identical re-send commits nothing.
4. The push runs CI, which builds the hub; the hub's loader re-validates every file and refuses
   a slug a hand-written guide uses. Deploy follows a green CI. Articles render under
   `/guides/<slug>` and join the guides index, sitemap and llms files.

---

## Rationale

- Git stays the single source of truth: every article is a reviewable, revertable commit, and
  the static build keeps the hub's speed and cost.
- Validating twice (webhook and build) means a bad file can never reach production: CI blocks it.
- The API host already hosts self-authenticated third-party callbacks with the same pattern.

---

## Alternatives Considered

### Alternative 1: Store articles in the database and render on demand

**Pros:** Live in seconds, no deploy.

**Cons:** The hub has no database access by design; adds runtime reads and cache invalidation
to a static site; content leaves version control.

**Rejected because:** It changes the hub's architecture for a few articles a week.

### Alternative 2: A CMS (headless) with a build hook

**Pros:** An editing interface.

**Cons:** A new vendor, a new account and its costs; content outside the repository.

**Rejected because:** Not needed while articles come from tools that can send JSON.

### Alternative 3: The route on the hub

**Rejected because:** Every apex `/api/*` path redirects to `api.` (next.config), and the API
host is where self-authenticated callers already live.

---

## Consequences

### Positive

- One signed request publishes an article; the response gives its future URL.
- A broken or colliding article fails CI and never deploys.

### Negative

- Publication takes a CI run plus a deploy (minutes), not seconds.
- `GITHUB_CONTENT_TOKEN` can write to the repository: it must be a fine-grained token limited
  to this repository's contents.
- No replay window: a captured request re-sends the same article, which commits nothing.

### Scientific debt created

- None.

---

## Review Criteria

- If publication volume grows past a few articles a day, or minutes of delay become a problem,
  revisit storage outside git.
- If a writer needs drafts or review before going live, publish to a branch and open a pull
  request instead of committing to `main`.
