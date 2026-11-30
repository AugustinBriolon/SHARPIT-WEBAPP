# ADR-163: Warm-up, drop and failure sets

**Status:** Accepted
**Date:** 2026-11-30
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-162 (blocks saved as done), ADR-151 (muscle freshness), ADR-158 (effort in words)

---

## Context

Since ADR-162 a strength session keeps each run of identical sets as its own `StrengthSet` row, so a
row can say what it was for. A warm-up at 40 kg before 60 kg work counted as work everywhere:

- volume;
- muscle freshness;
- the next session's prefilled load;
- the records;
- plan compliance.

Bevel and most strength loggers mark warm-up, drop and to-failure sets.

## Decision

- **Column.** `StrengthSet.kind` is `WARMUP | DROP | FAILURE`, or null for a working set. It is
  validated on both the activity and the live-session payloads, and written by both writers.
- **A warm-up** is listed with its exercise but counts nowhere:
  - not in volume (Today's « Volume »);
  - not in muscle freshness;
  - not in plan compliance;
  - not in the exercise history's last and best;
  - not in a progression day's best and volume.
- **A set to failure** without its own RPE reads as RPE 10 in muscle freshness.
- **A drop set** counts as work. The kind is kept for the athlete's own reading and for the coach.
- **On the iPhone.** A set's kind is picked from a menu on the set during the guided session. A
  change of kind starts a new block.

## Options considered

- **A column on the row (chosen).** One additive migration, and every reader filters with
  `isWarmup`.
- **A per-row flag only for warm-up.** Simpler, but drop and failure would need a second change.
- **Infer warm-ups from load (well under the session's top set).** No input asked, but it is wrong
  on pyramids and light technique work.

## Consequences

- **Positive.** Volume, freshness, records and next loads read the work only.
- **Negative.** Rows saved before carry no kind and read as working sets.
- **Neutral.** The web has no strength set editor, so a kind is set only from the iPhone.
