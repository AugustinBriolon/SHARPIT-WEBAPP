# ADR-235: Every sport counts, for the form and for the muscles

**Status:** Accepted
**Date:** 2026-12-26
**Author:** Augustin Briolon (with Claude Code)
**Related:** [ADR-151](./ADR-151-muscle-freshness-is-computed-on-read.md), [ADR-222](./ADR-222-a-run-tires-the-legs-even-without-a-load.md), [ADR-224](./ADR-224-the-watch-names-the-sport.md)

---

## Context

The watch names about 120 sports (ADR-224); SHARPIT plans a handful and files the others under
`OTHER`. The Core scores those from the heart rate, so they weigh on the form. Muscle freshness knew
shares for the planned sports only: a football match left the legs as fresh as a day on the sofa. A
HIIT recorded by the watch, filed under strength with no logged set, also tired nothing. In the other
direction, a breathing exercise counted as minutes of effort.

---

## Decision

1. **A named sport has its muscles** (`sport-muscles.ts`): hard sets per TSS point, in sixteen
   profiles (field, court, racket, climbing, downhill, rowing...). `ADR-224` said the name was for
   display only; freshness now reads it too. The type still decides the plan and the records.
2. **Its load is the Core's**, from the heart rate, when the session was scored. Otherwise the stored
   load, then the effort said, then easy hours.
3. **A strength activity with no set** and a known profile (HIIT, indoor cardio) reads as that sport.
   With sets, the sets alone count.
4. **No guess.** Golf, sailing, fishing and a name not listed tire no muscle; their load still counts
   for the form.
5. **Breathing and meditation** are left out of the form.
6. **A pulse series that covers less than four fifths of the session** no longer scores it alone:
   the mean pulse over the whole duration does. A watch started late and corrected on Garmin Connect
   to 30 minutes was scored on the 12 it recorded.
7. **A duration or a sport corrected on Garmin Connect** scores the session again. What the watch did
   not measure (distance, calories, the pulse curve) stays as recorded.

---

## Consequences

- The shares are judgements, set beside those of running and riding (ADR-222). They are to be
  corrected from how athletes say they feel.
- Only Garmin names the sport. Strava's unlisted sports are not imported, and Apple Health's arrive
  without a name: they count for the form, not for the muscles.
- A session stored before the Core scored other sports keeps a flat estimate until
  `db:backfill:session-observations` runs; the script now reads the heart rate from `measures`.
