# ADR-202: The week answers every profile setting, read once and on a rested reading

**Status:** Accepted
**Date:** 2026-12-19
**Author:** Augustin Briolon (with Claude Code)
**Related:** extends [ADR-201](./ADR-201-the-week-is-built-by-rules-not-written-by-a-model.md); [ADR-199](./ADR-199-what-the-athlete-declared-for-a-day-holds.md), [ADR-112](./ADR-112-every-endurance-plan-carries-two-strength-sessions.md), [ADR-068](./ADR-068-a-declared-zone-has-a-strategy-and-a-lifecycle.md)

---

## Context

The first week the engine built in production (2026-12-19, 00:51) showed three gaps:

- **No hard session.** The athlete generated before their night synced. Today's reading was low on confidence
  (0.55 against 0.91 the day before), and the Gate turned every hard session into endurance.
- **2.7 s**, not milliseconds. The engine took a few milliseconds. The rest went on the full coach context
  (the prompt's, about 630 ms of queries) and on the Gate context, read twice.
- **Settings ignored.** A test written for every setting an athlete gives SharpIt found 23 of 41 answered.
  Hours and slots, the calendar, the race (date, discipline, distance), sensitive zones, the strength venue,
  pool length, thresholds and the free words of a request changed nothing.

---

## Decision

1. **A week ahead reads a rested reading.** For a generated week, when today's reading is low on confidence
   and yesterday's is not, the Gate reads yesterday's (`restedSnapshot`). The model path does too.
2. **The athlete is read once.** The engine path loads the Gate context, the profile, the goals and the kept
   sessions in one parallel pass (`readAthleteForWeek`). The final check reuses that context, profile and
   zones. The coach context is no longer built for the engine. The facts shown while the week is built come
   from the same reading.
3. **Every setting has an effect, and a test** (`profile-coverage.test.ts`, one case per setting):
   - **Hours.** Slots, earliest and latest hours, and the calendar give each day its free stretches. A
     session fits the longest one and starts in the first that holds it. A hard session ends two hours
     before the bedtime target.
   - **Race.** Its date gives the phase when no plan does: 13 days out is a taper, 42 a peak. Its
     discipline weighs its sports and takes the long session and, on ties, the hard ones. Its distance caps
     the long one: 75 min of running for a 10 km, 150 for a marathon.
   - **Sensitive zones.** The sports that load them weigh a fifth and give way on a day with another
     sport. A strength exercise loading one is replaced by core work that leaves it out.
   - **Equipment.** The strength venue chooses gym or home exercises. The pool length goes into the swim
     steps.
   - **Age.** From fifty, the load is 10 % lower and hard sessions are three days apart.
   - **Thresholds.** Without a threshold for a sport, its hard session is tempo: an effort felt, not a
     zone the app cannot set.
   - **Free words.** « Plus de vélo », « pas de natation », « semaine légère », « no strength » and
     « hard week » are read in French and English, and a negated phrase is not read as an ask.
4. **The verdict and the fatigue read one day**, as the Gate already does. Only today's session is made
   easy and short (mobility at REST_ONLY). The other days are judged on their own morning.
5. **Strength:** a second session from seven sessions a week (it was six). Strength is the type athletes
   keep least, and the replay's adherence fell below the model's with the second session at six.

---

## Evidence

| Measure                                      | Before       | After                   | Command                                 |
| -------------------------------------------- | ------------ | ----------------------- | --------------------------------------- |
| Settings answered                            | 23 / 41      | 41 / 41                 | `vitest run …/profile-coverage.test.ts` |
| End to end, local DB, 30 weeks: p50 / p95    | 116 / 174 ms | 63 / 80 ms              | `yarn api bench:plan:time`              |
| End to end, first (cold) call                | 1,016 ms     | 178 ms                  | same                                    |
| Gate rejections over 168 replayed weeks      | 0 %          | 0 %                     | `yarn api bench:plan`                   |
| Weeks with 2–3 key sessions (43 model weeks) | 81.4 %       | 83.7 % (model 67.4 %)   | same                                    |
| Target/generated load gap (43 model weeks)   | 23.6 %       | 18.4 % (model 110.2 %)  | same                                    |
| Adherence to the session's type              | 85.5 %       | 85.07 % (model 85.07 %) | same                                    |

The production latency after this change is not measured yet: it needs a generation after the deploy.
Adherence is equal to the model's, not above it. The metric rewards the sport kept best, so a week of runs
only would win it, and that week would be worse.

---

## Consequences

- A week generated at night keeps its hard sessions when yesterday's reading was confident.
- An athlete's slots and calendar now set start times. The Gate's hour and calendar checks read them.
- The free words of a request are read by a small dictionary, not understood. Anything outside it is still
  ignored on the engine path.
- `readFocus`, the zone weights and the age and distance thresholds are coaching rules, not trial results.
  Read them again on a month of engine weeks.
