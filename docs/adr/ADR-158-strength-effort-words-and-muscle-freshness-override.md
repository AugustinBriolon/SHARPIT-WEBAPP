# ADR-158: Strength effort in words, and the athlete's word on muscle freshness

**Status:** Accepted
**Date:** 2026-11-30
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-146 (exercise notes), ADR-151 (muscle freshness), `research/competitive-gap-roadmap.md`
item 6

---

## Context

Muscle freshness (ADR-151) weighs each strength block by its RPE (`StrengthSet.rpe`, RPE 8 = one
working set), but nothing on the iPhone ever asked for it. Every guided session was counted at the
« unrated » factor. The computation also cannot see what was not logged (a move, a long walk, a
hard day on one's feet), and the athlete had no way to say « my quads are more tired than that ».
ADR-151 listed the next step, which nothing had done yet: feed freshness to the plan, so a tired
muscle gets lighter work.

Zing rates each set in five plain words (reps left in reserve) and lets the athlete edit a muscle's
recovery. Below 70 %, it lightens the load on that muscle.

---

## Decision

- **Effort in words (iPhone).** At the end of a guided session, « Tes exercices » lists each
  exercise done. A menu asks how its last sets were, in five words. Each word is stored as the
  block's RPE, which the server already accepts:

  | Word        | Meaning                    | RPE |
  | ----------- | -------------------------- | --- |
  | Sans effort | no difficulty              | 5   |
  | Facile      | some burn on the last reps | 6   |
  | Juste bien  | 2–5 reps in reserve        | 7   |
  | Dur         | 1–2 reps in reserve        | 9   |
  | À bloc      | could not finish           | 10  |

  An exercise left unrated sends no RPE, as before. Editing a session keeps the RPE
  (`V1ActivityStrengthSet.rpe`).

- **The athlete's word on a muscle.** `PUT /api/v1/muscle-freshness { muscle, freshnessPct | null }`
  sets a muscle for 48 hours. It is kept in Redis (`muscle-freshness:override:<athlete>:<muscle>`,
  48 h TTL), with no table: a feeling is about now, and the expiry is the rule.
  `GET /api/v1/muscle-freshness` applies it (`applyFreshnessOverrides`): the value, its state and
  `overriddenAt`. On the iPhone, today's rows open « Comment le sens-tu ? »: Frais 100, Un peu
  fatigué 70, Fatigué 50, Très fatigué 25, and « Revenir au calcul ». The row then reads
  « · selon toi ».
- **The plan reads it.** The week generator and « Ajuster le planning » get a
  « Fraîcheur musculaire » block: the muscles below « recovered » (80 %), lowest first, the
  athlete's word flagged. The rule is no heavy strength on them for 48 h (−30 to −50 % volume,
  no maximal load) or other groups instead, and no intensity on the sports that load a muscle
  below 40 % on day one.

---

## Options considered

### Option A — Words mapped to RPE; Redis for the override; a prompt block (chosen)

- **Pros:**
  - no migration;
  - the effort feeds the freshness model that already exists;
  - the override expires by itself;
  - the plan follows from the data, not from a new engine.
- **Cons:**
  - the effort is one word per exercise, not per set;
  - the plan's reaction depends on the model following the prompt.

### Option B — Rate every set as it is done

- **Pros:** finer, as Zing does.
- **Cons:** a question after every set of a session followed on the phone. The athlete's own rule
  on haptics and interruptions favours one question at the end.

### Option C — Store overrides in a table

- **Pros:** history of what the athlete said.
- **Cons:** a migration, plus an expiry job, for a value that is meant to vanish in two days.

---

## Consequences

### Positive

- Guided sessions finally carry an RPE, so muscle freshness stops treating every set as « unrated ».
- The athlete can correct the model where it cannot see, and the plan spares the muscle.

### Negative

- Without Redis (local development) an override cannot be set (503); the computed value stays.
- The Gate does not enforce the freshness rule; only the prompt carries it.

### Neutral

- `MuscleFreshness` gains `overriddenAt`.
