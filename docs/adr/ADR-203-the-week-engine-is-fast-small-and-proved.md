# ADR-203: The week engine is fast, small, and held by properties and proofs

**Status:** Accepted — speed figures corrected by [ADR-204](./ADR-204-the-engine-builds-with-the-rejecting-rules-only.md) (measured warm here; cold they were ×14 p50, ×17 p95)
**Date:** 2026-12-19
**Author:** Augustin Briolon (with Claude Code)
**Related:** amends [ADR-201](./ADR-201-the-week-is-built-by-rules-not-written-by-a-model.md) (the model path is gone); [ADR-202](./ADR-202-the-week-answers-every-profile-setting.md)

---

## Context

The athlete asked for four things on the week engine and the Plan Gate. It should be 100× faster, half the
size without breaking anything, every bug fixed so far a property test, and every implicit invariant proved
or broken.

---

## Decision

1. **Speed: read each thing once.** A profile showed that 56 % of the engine's time went on formatting a
   time zone, for every day of two years of load history, on every Gate pass. The changes:
   - The engine hands the Gate the 56 days it can read: the oldest look-back is a 42-day chronic load from
     a Monday up to a week before the start.
   - `computeTrainingDayId`, the epoch days, the week keys, the exercise keys and the trip dates are pure
     functions of their input, so each is worked out once.
   - The training load is read once per history and per day (`trainingLoadAt`).
   - Proof that nothing changes: on UTC (the server's clock), the engine's 168 replay weeks and every Gate
     verdict are byte-identical before and after (`bench:plan:oracle`).
2. **One week key.** Five rules and the engine each had their own. Three used `toISOString()`, which names
   the Sunday before on a clock east of UTC. `weekKeyOf` is the local Monday, and so are the shared
   `judgedWeeks` and `weeklyCounts`.
3. **Deleted:** the language-model week path (prompt, context, flag `SHARPIT_PLAN_GENERATOR`), and the
   code only its prompt used:
   - the day frame;
   - the plan's normaliser (« Ajuster » keeps the prescription half, as `normalize-coach-prescriptions`);
   - the plan's loose schemas;
   - the execution digest;
   - the FTP confidence block;
   - the race-feasibility and step-race lines.

   The access checks are unchanged: consent, Pro and the free week, rate limit, budget.

4. **Every past fix is a property** (`week-engine.properties.test.ts`, 23 properties). Each runs on 2,000
   seeded athletes in CI and was run on 20,000, on UTC and on Paris time. The generator draws every input
   the engine reads.
5. **Invariants are proved where the domain is finite or the argument structural**
   (`invariant-proofs.test.ts`):
   - the rested reading over all 25 tier pairs;
   - the week key on every day from 1970 to 2100;
   - the trip overlap against the old implementation, with the floor argument;
   - the premises of « no rejected session » and of determinism, checked statically so a change that
     breaks one fails the build.
6. **What the properties broke, and is fixed:**
   - A hard session the day before or after one already planned. A planned hard session now keeps the
     days beside it easy.
   - A hard session the day after a race. That day is now easy and short.
   - A week over the tolerated load with every session at its shortest. The engine now drops the
     easiest session, down to two.
   - Intensity lost when today had to be easy and the long session took the only other day fit for it.
     Hard sessions now take scarce days first.
   - Intensity lost when the spread days all sat by a planned hard session while a free day was left
     out. Days fit for intensity are now swapped in.

---

## Evidence

| Ask                      | Target    | Achieved                                                                                                                 | Command                             |
| ------------------------ | --------- | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------- |
| Faster                   | ×100      | **×19 p50, ×28 p95** on engine CPU: 1,404 → 76 µs, 4,718 → 166 µs                                                        | `bench:plan:speed`                  |
| Smaller                  | −50 %     | **−11 %** of the engine and Gate's own code (8,222 → 7,300 lines); −1,115 production lines in all, and −1,070 test lines | `git diff --numstat 2905e787`       |
| Past fixes as properties | all       | 12 of 12 in-scope fixes, plus 5 found here; 11 out-of-scope fixes listed below                                           | `vitest run week-engine.properties` |
| Invariants               | all found | 30 stated; 23 held by properties, 7 proved; 5 broken and fixed; 1 premise shown fragile                                  | `vitest run week-engine`            |

**What blocks the rest.**

- **×100.** One evaluation of the 22 Gate rules takes about 27 µs, already above the 14 µs a ×100 week
  would allow. Going further means rewriting the rules as an incremental check, which changes the Gate
  rather than its cost.
- **−50 %.** Everything left in scope has a caller. The session analysis (`coach-analysis`, the run and
  bike work blocks) shares the folder but is live.

**Out of scope, by the scope agreed (engine and Gate):** fixes to session analysis (14513bad, 193df826,
bbe762bd, 22dba881), billing, push, Upstash, UX, dedup (96fef98d), and the model's JSON (f8d8e683, path
deleted).

**Proved conditional, not absolute:** `trainingLoadAt` assumes a history is never mutated after it is read.
The Gate's type makes it readonly; a cast would serve a stale reading (the test shows it).

---

## Consequences

- There is no switch back to the model. Reverting means reverting this ADR's commits.
- Relevance on the replay: 0 rejections, constraints held 100 %, adherence 85.2 % (model 85.1 %). The load
  gap moves from 18.4 % to 19.6 %, the cost of dropping sessions and of keeping intensity off days next to
  planned hard ones.
- `PROPERTY_WEEKS=20000` reruns the properties at depth.
