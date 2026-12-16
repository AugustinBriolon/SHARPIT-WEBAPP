# ADR-198: A generation says where it really is, and a food entry is stored once

**Status:** Accepted
**Date:** 2026-12-16
**Author:** Augustin Briolon (with Claude Code)
**Related:** [ADR-061](./ADR-061-the-food-log-lives-in-sharpit.md), [ADR-095](./ADR-095-the-plan-never-runs-out-mid-training-plan.md), iOS ADR-0070

---

## Context

While a week was being written, the app named what the coach « reads » on a three-second timer: an
athlete with no injury was told their injuries were being taken into account. The job it polls held
only the drafts, so nothing truer could be shown. Each job write reads the job, then stores it
whole; a draft landing after the finished week put it back to « running ».

The app also keeps writes made without a network and sends them later. A food entry is a plain
insert: sent again after a lost answer, it was stored twice.

---

## Decision

1. `POST /api/v1/coach/plan/jobs` only checks what may refuse (consent, Pro, rate limit, budget)
   before it answers; the athlete is read in the job.
2. A job carries `stage` (`reading`, `thinking`, `writing`, `checking`) and `facts`: what was read,
   as a code and a value (`planFacts`). A fact exists only when its data does. The app words it.
3. A job's writes run one after another; drafts are written at most every 700 ms.
4. A food entry, and a named meal, may carry an `id` (UUID) chosen by the app. An entry already
   stored for this athlete under that id is answered as it is.

---

## Options considered

- **An `Idempotency-Key` header with the response kept in Redis.** Covers any route, but keeps
  what the athlete ate in a second store for days, outside the account's deletion. Rejected.
- **The id chosen by the app.** Uses the primary key, with no migration, and lasts as long as the
  entry. The app can also edit or delete an entry it has not sent yet. Chosen.

---

## Consequences

- An older app ignores `stage` and `facts`, and an older request without an `id` works as before.
- Other creations (a planned session, an activity, a goal) are still not safe to send twice; the app
  does not keep them offline.
- Facts sit in Redis with the job, for the day the job lives.
