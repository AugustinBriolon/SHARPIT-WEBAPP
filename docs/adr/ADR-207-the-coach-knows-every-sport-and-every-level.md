# ADR-207: The coach knows every sport and every level, and every workflow is tested

**Status:** Accepted
**Date:** 2026-12-19
**Author:** Augustin Briolon (with Claude Code)
**Related:** extends [ADR-201](./ADR-201-the-week-is-built-by-rules-not-written-by-a-model.md), [ADR-205](./ADR-205-the-week-passes-an-expert-coach-audit.md); [ADR-112](./ADR-112-every-endurance-plan-carries-two-strength-sessions.md)

---

## Context

With no model left in week generation, the engine is the coach. It coached one kind of athlete: every
level got the same efforts and doses, every strength session was the same one, an athlete of mobility
alone was given loaded strength, and B and C races were treated like any race day. Nothing checked the
combinations an athlete can be in.

---

## Decision

1. **A knowledge base by level** (`coach-knowledge.ts`). The level is read from the weekly load of the
   last four weeks: novice under 60, intermediate from 60, advanced from 200, elite from 450. With no
   history, an athlete who knows their thresholds and asked for hard weeks starts as intermediate, and
   everyone else as novice. Each level sets:
   - the efforts a hard session may take (a novice trains tempo only; VO2max starts at advanced);
   - the hard sessions a week (1, 2, 3, 3);
   - the minutes of work per hard session, floor and ceiling;
   - the length of repeats (a novice's are half as long) and their count (two more for an elite);
   - the longest session (×0.6 to ×1.2 of the reference) and the longest run (60 to 180 min);
   - strength: one set fewer for a novice, two more movements for an elite.
2. **Every sport profile gets its own coaching.**
   - Strength alone: legs, upper body and whole body in rotation, never the same on two days running.
   - Mobility or stretching alone: range work only, hips then spine, never loaded strength.
   - Endurance athletes: two strength sessions of a week differ (whole body, then upper body and core).
   - Swimmers: an easy swim opens on four technique drills; a long swim is a « séance longue ».
   - No lifting on a day kept short and easy (the eve of a race): it becomes mobility.
3. **Step races** (`stepRaces`, from the goals' priorities).
   - B race: the two days before are short and easy, the three after hold no intensity, and the week
     carries three quarters of its load.
   - C race: it is one of the week's hard sessions, and the days beside it hold no other.
4. **80/20 trims before it drops.** Hard sessions come down to the least work that trains their effort
   before one is given up.
5. **Every workflow is tested** (`workflow-matrix.ts`, in CI): 8 sport profiles × 4 levels × 6 phases
   × 16 situations = 3,072 weeks, each judged on 15 expectations — a week exists, the Gate rejects
   nothing, health comes first, only practiced sports, the level's efforts, doses, hard-session count and
   run length, quality for high-level athletes, sport-specific rules, and B and C races.

---

## Evidence

| Measure                           | Before                 | After                 | Command                             |
| --------------------------------- | ---------------------- | --------------------- | ----------------------------------- |
| Workflows passing                 | 1,639 / 3,072 (53.4 %) | **3,072 / 3,072**     | `yarn api bench:plan:workflows`     |
| Coach audit, 168 replay weeks     | 99.5 %                 | 99.9 %                | `yarn api bench:plan:coach`         |
| Coach audit, 2,000 drawn athletes | 99.2 %                 | 99.3 %                | same                                |
| Gate rejections, 168 replay weeks | 0 %                    | 0 %                   | `yarn api bench:plan`               |
| Engine time per week, cold        | 67 µs p50              | 72 µs p50, 126 µs p95 | `yarn api bench:plan:speed --fresh` |

Held: the 23 properties on 10,000 athletes, the proofs, 41/41 profile settings, every test of the
monorepo, and the payload shape.

**Against the targets asked:**

- **100× faster:** the engine is ×19 against its start (1,404 → 72 µs) and the week is ready in 0.6 s
  against 13.4 s for the model (×22). The rest of the wait is database round trips, not coaching.
- **100× more efficient:** tokens and cost per week went from 12,741 and $0.024 to zero.
- **Better than a professional coach:** not shown. The audit and the matrix check rules a coach applies;
  they do not measure outcomes. That needs athletes' results over months.

---

## Consequences

- The level thresholds, doses and rotations are coaching rules, not trial results. They live in one
  file, to be tuned against completion and progress.
- Not covered: bricks for triathletes (the generated shape has no brick link), two sessions a day,
  holidays, and sports outside run, bike, swim, strength and mobility (hiking has no coaching).
- A level is read from load alone: an experienced athlete back from a long break is coached as a
  novice until four weeks of load say otherwise, which is the safe side.
