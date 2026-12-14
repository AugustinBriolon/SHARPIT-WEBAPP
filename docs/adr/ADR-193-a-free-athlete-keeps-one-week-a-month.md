# ADR-193: A Free athlete keeps one week the coach wrote every thirty days

**Status:** Accepted  
**Date:** 2026-12-14  
**Author:** Augustin Briolon  
**Related:** amends ADR-097 (coaching is Pro-only), ADR-190 (the guest's first week), ADR-044 (billing)

---

## Context

ADR-097 made the whole coach Pro. The onboarding still writes a first week before the paywall, but `POST /api/v1/coach/plan/insert` refused to store it for a Free athlete ("free to read, not to keep"), and after the wizard `POST /api/v1/coach/plan` answered `pro_required` forever.

The owner's remark on 2026-12-14: an athlete who stays Free after the onboarding has nothing of what they started — the week they were shown is gone and the plan is empty — so there is no reason left to pay. The product has to be tried before it is bought.

No production figure backs this decision: Vercel's runtime logs keep an hour on this plan and a read of the production database was not available to the author of this change. It rests on the owner's own walk through the first run.

---

## Decision

A Free athlete may keep one generated week every thirty days.

- `AthleteProfile.freeWeekUsedAt` (nullable, additive migration) holds when the last free week was kept. Only `claimFreeWeek` writes it.
- `POST /api/v1/coach/plan/insert`: a Pro athlete passes as before. A Free athlete passes when `claimFreeWeek` takes the week — one conditional `UPDATE` (`freeWeekUsedAt` null or older than thirty days), so two requests sent together keep one week. The claim comes after the body is validated and is given back (`releaseFreeWeek`) when the week is not stored.
- `POST /api/v1/coach/plan`: a Free athlete may ask for a week while the free week is open (`requirePro(…, { allowFreeWeek: true })`). Writing a week does not spend it; keeping it does. The existing rate limit and AI budget cap the retries.
- The week kept at the end of the onboarding is that month's free week. The guest profile is the row the account claims (ADR-190), so the date follows it.
- A refusal is still `403 pro_required`, with `nextFreeWeekAt` when the cause is a spent free week. `GET /api/v1/pro` carries `freeWeek.nextAt` (null: open now) so a client can offer the generator or say when it opens.
- A kept week is stored whole: steps, paces and prescriptions, as a Pro week is. Everything else of the coach — chat, re-plan, analyses, check-ins, the push to a watch — stays Pro (ADR-097).

---

## Options considered

### Option A — Thirty rolling days from the last kept week (chosen)

One date on the profile, one conditional write. An athlete who keeps a week on the 28th does not get another on the 1st.

### Option B — One week per calendar month

Easier to say ("one a month"), but two weeks four days apart at a month's turn, and a time zone to pick for the boundary.

### Option C — Count `plan_week_added` product events

No migration. Rejected: an analytics table would become an entitlement ledger, a purge of old events would reopen every quota, and the check-then-insert is not atomic.

### Option D — Keep the onboarding week only, no monthly week

Smallest change. Rejected: after the first week the Free plan is empty again, which is the problem stated.

---

## Consequences

### Positive

- The week shown in the onboarding is in the Free athlete's plan when they reach the tabs.
- A Free athlete meets the paywall after using a week, with the date of the next one, not before seeing any.
- Every Free athlete who finished the onboarding before this change has `freeWeekUsedAt` null, so their free week is open at once.

### Negative

- Each Free athlete may cost one week generation a month (plus refused retries, capped by the AI budget) with no revenue.
- A deleted and re-created account gets a new free week; the guest limit per address (ADR-190) and the AI budget are the only brakes.
- A Free athlete can ask for several weeks before keeping one; only the kept one is counted.

### Neutral

- `pro_required` keeps its shape; `nextFreeWeekAt` and `freeWeek` are additions older clients ignore.
- The web generator's gate is the same route and follows the same rule.

---

## How this is shown to hold

- `free-week.test.ts`, `require-pro.test.ts`, `pro-v1.test.ts`, `coach/plan/insert/handler.test.ts`.
- In production, as a guest: a first insert answers 201, a second answers 403 with `nextFreeWeekAt`.
