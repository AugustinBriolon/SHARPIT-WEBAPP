# ADR-208: Bricks, second sessions and public holidays

**Status:** Accepted
**Date:** 2026-12-19
**Author:** Augustin Briolon (with Claude Code)
**Related:** extends [ADR-207](./ADR-207-the-coach-knows-every-sport-and-every-level.md); [ADR-152](./ADR-152-the-training-week-is-structured.md)

---

## Context

ADR-207 left four things uncovered: bricks for triathletes, two sessions a day, public holidays and
hiking. The engine placed one session a day at most, so an athlete asking nine sessions got seven, and a
triathlete never ran off the bike.

---

## Decision

1. **A triathlete's brick.** In the build and peak phases, a short easy run follows the long ride on the
   same day: 15 min for an intermediate, 20 for an advanced, 30 for an elite.
   - Not given to a novice, with a sore running zone, at reduced capacity, or on a day kept short.
   - The run starts as the ride ends, in the same free stretch, or there is no brick.
   - The two legs share a `brick` key on the proposal and on the recorded decision.
   - The Gate counts a brick as one session and asks no gap between its legs.
   - On insert, the legs are stored as one brick (`brickGroupId`, `brickOrder`). The key is read on the
     decisions, so an app that knows nothing of bricks still gets them.
2. **Second sessions.** When an athlete declares more sessions than a week has days, an advanced athlete
   gets up to two second sessions and an elite up to three.
   - They are short recovery outings, on the hard days first (hard days hard, easy days easy), then on
     the strength days, in another sport when the athlete has one.
   - A second session starts after the declared gap (four hours unsaid), or it is left out.
   - Never three sessions on a day, never two hard ones.
3. **Public holidays.** A holiday is not the working day the athlete described: its « short » length and
   its slots do not bind it, its hours, sports and calendar still do. The Gate reads the same list
   (`publicHolidays`). The calendar is metropolitan France's, computed, for athletes who read SharpIt in
   French. None is known for the others.
4. **Floors scale with the level.** A lighter athlete's shortest sessions are shorter (a 75-min long ride,
   not 90). Before, a small week could not hold its sessions and lost them one by one.
5. **What gives way over the tolerated load:** easy volume first, then a second hard session, before the
   strength or the long one.
6. **No hard session on a day with under forty minutes free.**

---

## Evidence

| Measure                                                            | Before        | After                 | Command                             |
| ------------------------------------------------------------------ | ------------- | --------------------- | ----------------------------------- |
| Workflows passing (9 sports × 4 levels × 6 phases × 18 situations) | 3,826 / 3,888 | **3,888 / 3,888**     | `yarn api bench:plan:workflows`     |
| Coach audit, 168 replay weeks                                      | 99.9 %        | 99.8 %                | `yarn api bench:plan:coach`         |
| Coach audit, 2,000 drawn athletes                                  | 99.3 %        | 99.4 %                | same                                |
| Gate rejections, 168 replay weeks                                  | 0 %           | 0 %                   | `yarn api bench:plan`               |
| Load gap on the model's 43 weeks                                   | 26.4 %        | 22.8 %                | same                                |
| Adherence to the session's type                                    | 85.1 %        | 85.0 % (model 85.1 %) | same                                |
| Engine time per week, cold                                         | 72 µs p50     | 75 µs p50, 137 µs p95 | `yarn api bench:plan:speed --fresh` |

Held: the 23 properties on 10,000 athletes (the one-session-a-day property now reads « a brick or a
double at most, never two hard »), the proofs, 41/41 profile settings, every test of the monorepo.

The properties caught two bugs on the way, both fixed: a second session ordered before the day's first
got no start time, and a swim's technique drills were read as its repeats in the title.

---

## Consequences

- The payload gains one optional field, `brick`. Apps in production ignore it and still store bricks.
- An intermediate triathlete's small week holds a brick only when its load has room for one.
- **Hiking is not covered.** It is neither a practiced sport of the catalog nor a session type of a plan:
  adding it is a product change (onboarding, settings, iOS), not an engine one.
- Holidays outside France, and regional ones (Alsace-Moselle, overseas), are not known.
- Not seen on a phone: a generated brick and a double in the app.
