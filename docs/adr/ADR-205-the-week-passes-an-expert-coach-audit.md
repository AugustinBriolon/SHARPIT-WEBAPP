# ADR-205: Every generated week passes an expert coach's audit

**Status:** Accepted
**Date:** 2026-12-19
**Author:** Augustin Briolon (with Claude Code)
**Related:** extends [ADR-201](./ADR-201-the-week-is-built-by-rules-not-written-by-a-model.md), [ADR-202](./ADR-202-the-week-answers-every-profile-setting.md), [ADR-204](./ADR-204-the-engine-builds-with-the-rejecting-rules-only.md)

---

## Context

The athlete generated a week in production on 2026-12-19 and asked for it to be judged as a real coach would.
The week ran 19–25 December, on a trip with running and strength only, with a knee pain and a foot issue in
the snapshot:

- Two hard runs were waiting on « confirm, reduced capacity ». The engine read the declared zones only, not
  the snapshot's conditions.
- The quality dose was too thin for the athlete's 250–300 load a week: tempo 2 × 10 min, threshold 2 × 8 min.
- Strength sat on the eve of a threshold session.

Behind that one week, the engine had no measure of coaching quality at all. The Gate holds safety and the
properties hold correctness, but neither checks training sense.

---

## Decision

1. **An expert coach's audit, as 17 checks** (`coach-audit.ts`, `yarn api bench:plan:coach`). It runs on the
   168 replay weeks and on drawn athletes, now generated with snapshot health conditions too.
   - **Health:** nothing waiting on a confirmation in a pained sport, and at reduced capacity one quality
     session at most; no intensity in a sport that loads a pain; no long outing on a pain.
   - **Training:** 80/20 (a quarter for « intensive »); a quality dose per effort by fitness; a warm-up and a
     cool-down; easy kept easy; the long session clearly the longest without taking over the week.
   - **Placement:** the day after the long session easy; strength not on the eve of a hard session; a rest
     day; no six days in a row.
   - **The season:** taper before the goal race; specificity toward a single-sport race; at most +10 % over
     recent weeks; deload after three building weeks; intensity in a healthy week.
2. **The engine reads the snapshot's conditions.** Zones come from declared zones and from pains still open,
   and capacity comes from the Gate's own reading (`limitingSignals`).
   - Limited capacity: no intensity.
   - Reduced capacity: one quality session at most, in a sport the pain leaves alone.
   - A sport that loads a pain gets no long outing, and its sessions stop at 75 min.
3. **Coaching rules in the engine:**
   - Three sessions make one quality session, one long and one easy; two quality sessions from four.
   - Hard sessions are sized by their work minutes per effort and fitness (`QUALITY_DOSE`), floor and ceiling.
   - 80/20 keeps at least one quality session.
   - Over the tolerated load, volume goes first and the hard sessions last.
   - Easy outings stop short of the long one, or grow when the long one is at its floor.
   - Hard comes before long when the two must touch.
   - Strength goes to a day that cannot take intensity.
   - The race's sport takes the quality and the easy days within sixteen weeks.
4. **Bug fixed:** a session too short for two repeats fell back to endurance steps under a hard title. It is
   now one continuous block at its effort.
5. **A floor in CI** (`coach-audit.test.ts`): the four health and session-shape checks at 100 %, and 99 % of
   all judgments, on 1,000 drawn athletes.

---

## Evidence

| Audit (`bench:plan:coach`, UTC)            | Before                | After           |
| ------------------------------------------ | --------------------- | --------------- |
| 168 replay weeks                           | 91.9 % (125 failures) | **99.5 %** (7)  |
| 2,000 drawn athletes                       | 94.9 % (597 failures) | **99.2 %** (85) |
| No confirmation on a pained sport (replay) | 81.0 %                | **100 %**       |
| No intensity on a pain (replay)            | 40.6 %                | **100 %**       |
| 80/20 (replay)                             | 77.5 %                | **100 %**       |
| Quality dose (replay)                      | 84.0 %                | **100 %**       |

The athlete's week, rebuilt on their snapshot, now has no intensity on the knee during the run-only trip
and no confirmation. It holds strength, easy runs of 60 min at most, and no 90-min long run.

**Invariants held:**

- 0 Gate rejections on 168 weeks;
- the 23 properties on 10,000 athletes;
- the 10 proofs;
- 41/41 profile settings;
- every test of the monorepo (the server suite alone has 2,928);
- the payload shape is unchanged.

**What moved, honestly:**

- Weeks with 2–3 key sessions on the model's 43 weeks: 83.7 % → 74.4 % (model 67.4 %). A pained or reduced
  week now holds fewer quality sessions on purpose.
- Load gap: 18.4 % → 24.7 % (model 110 %).
- Cold engine time: 56 → 67 µs p50.

**Left failing (85 of 10,600 drawn judgments):**

- Long-session shape and pain caps in weeks squeezed to two or three usable days.
- Strength on the eve of a hard session when the open days leave no other day.
- A handful of taper, deload and six-days cases in short or crowded windows.

---

## Consequences

- The audit is the yardstick for coaching changes: a change that lowers it needs a reason in its ADR.
- `QUALITY_DOSE`, the 80/20 shares, the 75-min pain cap and the session split are coaching rules, not trial
  results. Read them again against the athletes' completion of their weeks.
- Not covered: bricks for triathlon (the generated shape has no brick link), holidays, and B/C step races.
