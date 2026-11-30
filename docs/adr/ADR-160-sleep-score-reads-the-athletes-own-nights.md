# ADR-160: The sleep score reads the athlete's own nights

**Status:** Accepted
**Date:** 2026-11-30
**Author:** Augustin Briolon (with Claude Code)
**Related:** `docs/models/RECOVERY_MODEL.md` §5.2, `research/verdict-over-caution-2026-11-30.md`,
`research/bevel-gap-roadmap.md` §6 (guard G1)

---

## Context

The Today hero (`reasoning-v1`) said TRAIN_EASY on 46 % of 212 days and TRAIN_HARD on 10 %. Prod
data for the one real athlete showed where this came from, from 2026-09-01 to 2026-12-01.

- **Recovery was fine.** HRV and RHR were normal or better on 34 of 52 TRAIN_EASY days, and
  subjective wellness was HIGH on 42.
- **The sleep signal was not.** `sleepAdequacy` was ADEQUATE on 9 of 91 nights, and it rated 34 of
  the 43 nights Garmin scored ≥ 80 as insufficient.

Three mechanics in `scoreSleep` caused it:

1. **Absolute stage norms.** The restorative share (deep + REM) maps to 70 only from 40 %. This
   athlete's median is 35 %, so the stage half sat at 50 on most nights. Optical stage
   classification is the least reliable sleep measure (Fullagar 2015, already cited at Level 3–4).
2. **A debt that never lets go.** The debt is 7 × target minus the last 7 nights. A habitual
   7 h 15 sleeper with an 8 h target carries about 280 min every day, i.e. ×0.75 or less, whatever the
   night.
3. **Last night counted twice.** It enters the duration score and again the 7-day debt.

Bevel's most repeated accuracy complaint in its App Store reviews is the same pattern: "always says
rest", "poor sleep every night".

The Core is frozen (`CORE_ARCHITECTURE.md`). This is a calibration of an existing dimension: no new
engine, no new model output.

## Decision

- **Stages read against the athlete's baseline.**
  - `restorativeBaselinePercent` is the median restorative share of the nights before last night,
    once 7 such nights carry stages (14-night window).
  - The night's share is shifted by `45 − baseline` before the absolute table, so a usual night
    scores like a typical adult one (85).
  - The shift is clamped to −10…+15, so a watch that barely stages sleep cannot pass a poor night.
- **Debt against the habit, without last night.**
  - `sleepDebtExcessMin` sums `(habit − night)` over the six nights before last night.
  - The habit is the athlete's 14-night median, capped at the target.
  - The readiness modifier uses it. `sleepDebtMin` (absolute) is unchanged: it is still shown and is
    still read by fatigue and energy bank.
  - With fewer than 3 earlier nights the absolute debt is used.
- **No migration.** Both features are optional. Feature sets stored before keep the old behaviour.
  The engine now carries stages in the 14-night history.
- **Audit.** `inputSummary` also records `sleepDebtExcessMin`, `restorativeBaselinePercent` and
  `sleepDurationRatio`.

## Options considered

### Option A + B — Personal stage baseline and habit-relative debt (chosen)

- **Pros:**
  - Fixes the measurement rather than the outcome.
  - Keeps the absolute numbers on the sleep page.
  - Bounded and reversible.
- **Cons:**
  - A slowly worsening baseline is followed rather than flagged.
  - A chronic short sleeper is no longer penalized daily by readiness; the sleep page still shows
    the debt.

### Option C — Autonomic arbitration

When HRV ≥ baseline, RHR ≤ baseline and wellness is HIGH, sleep alone cannot push below TRAIN_SMART.

- **Pros:** Smaller change.
- **Cons:**
  - It patches the verdict while the sleep signal keeps misreporting, so the sleep ring and the
    coach would still say "insufficient".
  - It masks real sleep loss when HRV lags.

### Option D — Keep the model, lower the athlete's target

- **Cons:** It moves the problem to a setting, and does nothing for stage norms.

## Consequences

### Positive

A replay of the 91 nights through the real extractor (data copied from prod, read-only) gave:

| Measure                                     | Before  | After   |
| ------------------------------------------- | ------- | ------- |
| ADEQUATE or better                          | 4       | 58      |
| Garmin-≥ 80 nights rated insufficient       | 40 / 43 | 2 / 43  |
| Garmin-< 65 nights still rated insufficient | —       | 17 / 21 |

The last row shows that real poor nights are still caught.

### Negative

- The predicted effect on the hero (fewer TRAIN_EASY days with normal HRV) was not replayed through
  `reasoning-v1`. It must be checked on prod over the next two weeks.
- **Falsifier.** On newly « go » days, the athlete reports « Mal » after hard sessions more often
  than today's rate (1 of 15). In that case the shift bounds are too wide.

### Neutral

- Core unit tests: 648 pass. Recovery benchmarks: 10 / 10. Both are unchanged, because the scenarios
  build feature sets without the new fields.
