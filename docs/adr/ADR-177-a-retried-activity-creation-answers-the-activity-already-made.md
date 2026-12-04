# ADR-177: A retried activity creation answers the activity already made

**Status:** Accepted
**Date:** 2026-12-04
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-040 (`/api/v1` contracts), iOS `docs/adr/0030` (the guided strength session)

---

## Context

The iPhone saves a guided strength session with `POST /api/v1/activities`, retried on a timeout
or a 5xx (four tries). The handler inserts the row, then awaits the observation sync. When that
sync throws, or the answer is lost on the way back, the client sees a failure after the insert:
each retry, and each new tap on « Enregistrer », made one more copy of the session.

## Decision

Before creating, the handler looks for the activity this request already made: same athlete,
sport, start and duration, logged by hand in the last 15 minutes
(`findJustCreatedActivity`). When found, it runs the observation sync again (keyed by the
activity, so idempotent) and answers that row with 200.

## Options considered

### Option A — Match on the request's own fields (chosen)

- No migration, no change to any client: the iPhone already sends the session's fixed start.
- Two sessions of the same sport, start and duration logged by hand within 15 minutes are read as
  one. Nobody logs that on purpose.

### Option B — A client idempotency key stored on the activity

- Exact, whatever the fields.
- Needs a column and a migration, and every client to send the key; the pending activity
  migration is already held back.

## Consequences

### Positive

- A lost answer no longer duplicates a strength session.

### Negative

- The 15-minute window is a product choice. A retry later than that still creates a copy.

### Neutral

- Provider syncs are untouched: they are keyed by `stravaId`, `garminId` and `appleHealthId`.

## References

- `packages/server/src/handlers/activities/handler.ts`
- `packages/server/src/lib/queries/index.ts` (`findJustCreatedActivity`)
