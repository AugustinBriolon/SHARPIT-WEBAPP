# ADR-197: /admin sets the revenue against every cost

**Status:** Accepted
**Date:** 2026-12-15
**Author:** Augustin Briolon (with Claude Code)
**Related:** [ADR-104](./ADR-104-ai-cost-per-athlete-is-priced-from-recorded-tokens.md), [ADR-169](./ADR-169-the-coach-budget-is-counted-in-dollars.md), [ADR-196](./ADR-196-computed-readings-when-no-model-may-run.md)

---

## Context

ADR-104 put each athlete's AI cost on `/admin`, but nothing said whether SharpIt pays for itself:
the fixed bills, what Pro brings in after VAT and Apple, and how many Pro athletes cover the rest
were worked out by hand once (cost audit, 2026-12-02) and went stale. Since ADR-196 a Free athlete
costs no model call for compliance or the week's figures, which changes the sum.

---

## Decision

`/admin` opens on the month's account, read from the database each visit (`GET /api/web/admin-costs`,
admins only, `loadCostOverview`):

- **AI:** the last 30 days of `AiUsageEvent` priced as in ADR-104, split by feature, by tier (the
  athlete's tier today), and per day; the mean of a Pro athlete who used it and the dearest one.
- **Fixed bills:** only the ones SharpIt alone pays, read live, never estimated. Neon is read from
  its API (`NEON_API_KEY`, `NEON_PROJECT_ID`) and priced at the Launch rates in
  `@sharpit/app/lib/admin/business-costs`, its compute so far carried on to the end of the billing
  period so it reads against the AI's 30 days (a projection, shown under the spend to date, and the only one counted); the answer is kept 24 h in Redis, so one call a day, and a
  failed read shows no Neon line for an hour. Bills shared with other projects (Vercel, the Apple
  developer account) and free tiers (Clerk, Sentry, Langfuse, Upstash) are left out.
- **Revenue:** active or grace-period subscriptions from Apple or Stripe, Sandbox purchases left
  out, each at its App Store price without the 20 % VAT and Apple's commission (30 % until the
  Small Business Program is accepted, then 15 %), in dollars at a fixed rate. A Pro granted from
  `/admin` brings nothing in and is counted apart.
- **Break-even:** the Pro athletes whose monthly margin (net monthly price minus a Pro athlete's
  AI) covers the fixed bills and the Free athletes' AI; none when the margin is not positive.

- **Margin per Pro athlete:** each Pro's plan, net as above, minus their own AI of the month,
  lowest first; a Pro granted by hand brings nothing.
- **Coach ceilings are replayed before they change.** The month's coach calls of the Pro athletes
  run through each candidate ceiling (`COACH_BUDGET_POLICIES`: today's 0.25 $ per 24 h, 0.15 $ per
  24 h, 5 $ per 30 days) as the gate would, and the page counts the questions each would have refused
  and the athletes it would have stopped. A ceiling that protects the margin is only adopted when it
  refuses nothing to real use: the coach's experience is the constraint, the margin the goal.

The operator's reads span every athlete on purpose, so both `/admin` handlers run inside
`acrossAthletes` (the athlete-scope guard); before, the athlete list logged a scope error in
production and failed in development.

---

## Consequences

- The price of Pro, the coach budget (ADR-169) and the Free tier can be judged on one page.
- The gate itself (ADR-169) is unchanged by this ADR. Whether a monthly envelope should replace
  the daily ceiling is read from the replay on production data, not decided here. On the local
  dataset one heavy day already shows the trade: the daily ceiling refuses 7 of 27 questions, a
  5 $ monthly envelope none.
- Every rate on the page is an assumption with its date in code: a change of price, commission or
  bill is a one-line edit there, not a schema change.
- The tier split uses today's tier, so an athlete who moved tier inside the window counts whole
  under the new one.
