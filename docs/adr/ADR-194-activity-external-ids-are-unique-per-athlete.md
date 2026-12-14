# ADR-194: Activity external ids are unique per athlete

**Status:** Accepted  
**Date:** 2026-12-14  
**Author:** Augustin Briolon  
**Related:** none

---

## Context

`Activity.garminId`, `Activity.stravaId` and `Activity.appleHealthId` were each `@unique` across the whole table. A second SharpIt account linked to the same Garmin, Strava or Apple Health source imported nothing: the create hit the global constraint, the error was swallowed and the sync reported success.

Worse, `findMatchingActivity` looked an external id up with `findUnique` on that global key, with no athlete filter. An activity of another athlete carrying the same id was returned as the match, so a sync could merge into a row that is not the athlete's.

The fix was prepared on 2026-09-28 and held until the owner agreed to a production schema change (2026-12-14).

---

## Decision

- The schema replaces the three field-level `@unique` with `@@unique([athleteId, stravaId])`, `@@unique([athleteId, garminId])` and `@@unique([athleteId, appleHealthId])`.
- Migration `20261214200000_activity_external_ids_per_athlete` drops the three global indexes and creates the three compound ones. The SQL is the one `prisma migrate diff` writes for this schema change. No row is touched: every pair is already unique, since each id was unique on its own.
- `findMatchingActivity` looks each external id up with `findFirst` scoped to the athlete.

---

## Options considered

### Option A — Compound unique per athlete (chosen)

Keeps the idempotency guard a re-sync relies on, inside one athlete.

### Option B — Drop the constraint, keep only lookups

Rejected: two concurrent syncs could then insert the same activity twice for one athlete.

---

## Consequences

- Two accounts on one Garmin, Strava or Apple Health source each get their own activities (App Review account, a coach testing on their own watch).
- A sync can no longer match or merge another athlete's activity by its id.
- The migration is applied to production by the API build (`yarn db:migrate:deploy`) on push.
