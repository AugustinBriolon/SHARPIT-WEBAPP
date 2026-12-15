# ADR-195: sharpit.app counts visits from AI assistants

**Status:** Accepted
**Date:** 2026-12-14
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-187 (SEO/GEO P1), `docs/aeo/brief-seo-geo.html` ticket 16

---

## Context

The SEO/GEO brief (ticket 16) asks to know how many visitors reach sharpit.app from an AI
assistant (ChatGPT, Perplexity, Gemini, Claude, Copilot), since being cited by them is a goal of
the brief. sharpit.app had no audience measurement at all, and its pages are static: no server
code sees a visit. Two ways were weighed: Vercel Web Analytics (a third-party script, data in
Vercel's dashboard) or a counter of our own. The athlete chose our own (2026-12-14): the data stays
in our database and no third party is added to the site.

## Decision

- A client component in the hub's root layout (`AiReferralBeacon`) reads `document.referrer` and
  `utm_source` on arrival, on `sharpit.app` only. When they name an assistant
  (`@sharpit/app/lib/seo/ai-referrals`), it sends `{ source, path }` with `navigator.sendBeacon`
  as `text/plain` (a simple request, no preflight) to `POST api.sharpit.app/api/v1/ai-referrals`.
- The route is public (`PUBLIC_PATHS`), accepts a known assistant and a bare page path only,
  is limited to 30 a hour per caller address (fail closed), and increments
  `AiReferralVisit(day, source, path).visits`. Nothing about the visitor is stored: no address,
  no cookie, no id. The privacy policy names it.
- The figures are read on `/admin` (« Visites venues des IA », since 2026-12-15): the last 30 days per
  assistant and the eight most visited landing pages, from `GET /api/web/admin-ai-referrals` (admin only).
- The hub's CSP `connect-src` falls back to `https://api.sharpit.app` when `NEXT_PUBLIC_API_ORIGIN`
  is unset.

## Consequences

- Visits from an assistant that sends no referrer and adds no `utm_source` are not counted
  (several apps strip the referrer): the figure is a floor.
- The brief's second half — a log of AI crawlers' visits — is not built: static pages run no code
  per request, and widening the hub proxy to every page would cost a function call per view.
  Vercel's own firewall view shows bot traffic meanwhile.
- A visitor with JavaScript off or an ad blocker that drops beacons is not counted.
