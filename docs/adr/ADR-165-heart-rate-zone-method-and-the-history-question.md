# ADR-165: Heart-rate zone method and the history question

**Status:** Accepted
**Date:** 2026-11-30
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-012 (dated threshold snapshots), ADR-125 (privacy export), `research/bevel-gap-roadmap.md`
lot 5

---

## Context

Heart-rate zones were fixed percentages of the lactate threshold (Z1 < 81 %, Z2 81–89 %, Z3 89–93 %,
Z4 93–100 %, Z5 ≥ 100 % of LTHR). Many athletes train on zones from their watch or coach that are
bounded on maximum heart rate or on the heart-rate reserve instead. Bevel lets the athlete choose,
and asks whether the change rewrites the whole history or applies from today.

Two readers bound zones:

- the activity detail, computed on read with the current profile (`streams.ts`);
- the feature engine, which stores `timeInZones` per session in `FeatureSet.data`.

Threshold values already have their own dated history (ADR-012). Only the method needs one.

## Decision

- **Three methods** (`HrZoneMethod` enum on `AthleteProfile.hrZoneMethod`, default `LTHR`):
  - `LTHR`: today's bounds, unchanged numbers.
  - `MAX_HR`: % of max HR — Z1 < 60, Z2 60–70, Z3 70–80, Z4 80–90, Z5 ≥ 90. The common five-zone
    %HRmax model (as used by Garmin, Polar and most watch makers).
  - `HR_RESERVE`: Karvonen — the same 60/70/80/90 bounds on the reserve:
    `bound = rest + pct × (max − rest)`. ACSM's Guidelines for Exercise Testing and Prescription
    prescribe intensity as %HRR; Karvonen, Kentala & Mustala (1957) defined the formula.
- **Fallback, explicit.** `HR_RESERVE` needs a resting HR, else it falls back to `MAX_HR`; `MAX_HR`
  needs the profile's max HR (never a session's peak), else it falls back to `LTHR`. The method
  actually used is exposed as `analysis.hr.hrZoneMethod` (null when there are no zones) and
  `analysis.thresholds.hrZoneMethod`, so the app can label it.
- **Resting HR.** The feature engine reads the resting HR as of the session's day
  (`ExtractionContext.restingHr`). The activity detail reads the latest one, fetched only when a
  reserve method is in play.
- **Only the bounds change.** TSS, TRIMP and the load are computed as before.
- **The history question** applies to a change of method only:
  - `hrZoneMethodSince` (training day `YYYY-MM-DD`, null = whole history) and `hrZoneMethodBefore`.
  - The method on day D: `hrZoneMethod` when since is null or D ≥ since, else
    `hrZoneMethodBefore ?? LTHR`. A read with no day (today) takes the current method.
- **API.** `PATCH /api/v1/athlete-profile` accepts `hrZoneMethod` (`LTHR` | `MAX_HR` |
  `HR_RESERVE`) and `hrZoneMethodScope` (`history` | `fromToday`). An absent scope means
  `history`: a client that only sends a method states the method, and the server never guesses a
  split date. `GET` returns `hrZoneMethod`, `hrZoneMethodSince`, `hrZoneMethodBefore`.
  - `history` → since = null, before = null; every SESSION feature set of the athlete is invalidated.
  - `fromToday` → before = the method in effect yesterday, since = the athlete's today (their
    training-day time zone); SESSION feature sets from today on are invalidated.
  - Unchanged method → nothing written or invalidated (except `history` over a split, which clears
    it).
- **Recompute.** Invalidated session features are recomputed lazily by the feature engine
  (`ensureSessionFeaturesInRange`), as for any stale session.
- **Migration.** Additive: one enum, three columns, existing rows default to `LTHR`.

## Options considered

- **Last switch only (chosen).** Three columns, one comparison per read. The cost: a second
  `fromToday` switch forgets the first one's earlier method — days before the first switch take the
  method in effect yesterday.
- **A dated history of methods (rows like threshold snapshots).** Exact for every switch, but a
  table, a query per read and an editing surface for a choice athletes rarely make twice.
- **Recompute nothing, apply on read only.** Simple, but stored `timeInZones` would disagree with the
  detail view.

## Consequences

- **Positive.** Zones match the athlete's watch or coach. Old sessions keep the zones the athlete
  trained on when they ask so.
- **Negative.**
  - Only the last switch is remembered.
  - A `history` switch invalidates every session feature set; the first reads after it recompute
    what they touch.
  - The activity detail uses the latest resting HR, not the one of the session's day.
- **Neutral.** The three fields are in the personal-data export.
