# ADR-178: A posture or mobility zone is asked about monthly and moves to upkeep

**Status:** Accepted
**Date:** 2026-12-04
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-068 (the zone lifecycle), ADR-171 (a quiet zone is asked about less; it left
this open), ADR-153 (the post-session question)

---

## Context

A posture or mobility zone had no lifecycle. It was never asked about, its strategy was
`correct` whatever the athlete answered, and the plan aimed a corrective exercise at it in every
strength session for as long as it stayed declared. Nothing told the athlete, or the plan, that
it had eased.

## Decision

1. **Asked once a month.** An open posture or mobility zone is asked about after 30 days without
   a reading (counted from its declaration when it has none), 60 days once it is quiet (2/10 or
   under, or under watch). Never after a session: it does not change from one session to the next.
   The question asks how freely it moves, not how much it hurts.
2. **Upkeep is derived, not stored.** A zone under watch, or with at least two readings at 2/10
   or under covering 28 days, is « en entretien ». It keeps the `correct` strategy on the wire
   (older iPhone builds decode a closed list) and changes its words. A reading above 2/10 puts it
   back to « à corriger » at once.
3. **The plan follows.** A zone to correct stays a target of every strength or mobility session.
   A zone in upkeep asks for one reminder a week.

## Options considered

### Option A — Derive upkeep from the readings and the status already stored (chosen)

- No migration, no new status, no change to the iPhone: the existing check-in sheet already asks
  a posture zone its discomfort on 0–10.
- The words « en entretien » exist only in the projection; the stored status says nothing new.

### Option B — A new `MAINTENANCE` status and a three-answer question

- Says exactly what the athlete answered (freer, same, stiffer).
- A schema change, a new sheet on both clients and a new push answer set, for the same effect on
  the plan.

### Option C — Close the zone automatically once quiet

- Rejected as in ADR-068 and ADR-171: closing is the athlete's statement.

## Consequences

### Positive

- A posture or mobility zone moves: it is asked about, it eases, the plan lightens.
- An eased zone stops taking an exercise in every session.

### Negative

- The thresholds (30 and 60 days, 2/10, 28 days) are product choices, to be reviewed by a
  physiotherapist with those of ADR-171.
- The monthly question appears on the zone's page only; no push carries it.

### Neutral

- Closing a posture zone is still proposed by the rule of ADR-068 (two weeks at 0/10).
- No existing zone is modified by the deployment.

## References

- `packages/app/src/lib/physical-health/zone-follow-up.ts` (`isMaintainedZone`,
  `zoneStrategyWords`)
- `packages/app/src/lib/physical-health/reassessment-due.ts` (`CORRECTIVE_SILENCE_DAYS`)
- `packages/app/src/lib/physical-health/zone-training-rules.ts`
