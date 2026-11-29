# ADR-151: Muscle freshness is computed on read

**Status:** Accepted
**Date:** 2026-11-29
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-146 (exercise notes), iOS ADR « Fraîcheur musculaire »

---

## Context

The plan generator already says « 48 h entre deux séances sur les mêmes muscles », but nothing
measures it. The athlete wants to see, per muscle, how recovered they are (body map, list, a card).
Strength apps only count lifting; for a triathlete the legs are tired by the run and the bike too.

---

## Decision

Freshness is a read model, computed from data already stored. No table and no migration.

- **Unit:** the hard set. A logged block (`StrengthSet`) adds `sets × RPE factor` (RPE 8 = 1, no
  RPE = 0.85, clamped 0.5–1.2) to the catalog's `target` muscle, and half that to the muscles the
  target usually recruits (`SECONDARY_BY_TARGET`). Stretches add nothing.
- **Endurance:** run, bike, swim and hike add a share of the session's TSS (`Activity.load`, else
  50 TSS per hour) to the muscles they load (`ENDURANCE_SETS_PER_TSS`); a triathlon splits its
  load in three.
- **Recovery:** each dose decays with a half-life of 30 h (large muscles) or 20 h (small ones).
- **Score:** `freshnessPct = 100 × (1 − remaining fatigue / capacity)`, where capacity is the
  athlete's biggest day on that muscle in the last 42 days (at least 10 hard sets). States:
  `recovered` ≥ 80, `fatigued` ≥ 40, `exhausted` below, `calibrating` when the muscle was loaded on
  fewer than two days in the window.
- **API:** `GET /api/v1/muscle-freshness?trainingDayId=YYYY-MM-DD` (default today; a past day is
  read at 23:59 UTC) answers all 16 catalog muscles. Code:
  `packages/server/src/lib/strength/muscle-freshness.ts`.
- **Access:** free — the athlete's own data. Using it in the plan or the coach will be Pro.

---

## Consequences

- Nothing is stored, so changing a constant rescores the whole history at once.
- One query per read over 42 days of activities; add a cache if it shows up in Vercel CPU.
- Secondaries follow the target, not the motion: a fly counts on the triceps like a bench press.
  The iOS exercise sheet keeps a finer per-motion map (`MuscleSecondary`); moving it to the server
  is the upgrade if a muscle reads wrong.
- Sets without a catalog match (no id, name not resolved) load nothing.
- The plan generator and the coach do not read it yet.
