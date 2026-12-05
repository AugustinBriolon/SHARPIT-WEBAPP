# ADR-183: A quality run's intensity is read on its work, not on its average

**Status:** Accepted
**Date:** 2026-12-05
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-173 (computed compliance for Strava-only sessions), ADR-036 (compliance analysis
runs in the background), ADR-115 (declared warm-up in the analysis)

---

## Context

On 2026-12-05 the athlete ran a planned tempo session: 15 min warm-up, 50 min at 5:20–5:38/km
(87.5–92.5 % of threshold speed), 5 min cool-down — 70 min. He stopped at 54 min, short on time.
The compliance reading came back **EASIER, 55/100**: « séance réalisée en endurance fondamentale
au lieu de l'intensité tempo prévue », citing a 5:55/km average.

The prompt carried one pace for a run: the whole-session average, warm-up and cool-down included.
The cached Garmin stream says otherwise: 15 min at ~7:20/km, then ~39 min at 5:31/km — inside the
band the watch showed — with heart rate rising from ~135 to ~150 bpm. The session was short, not
easy. A cycling session already avoids this trap: its work is read from the power stream
(`bike-work-blocks.ts`) and the prompt warns that avg/NP are diluted. Running had neither.

The step's own note also read « Reste bien en zone 2 » under a tempo target — the model quoted a
« zone 2 cible de 5:40/km ». A contradiction in the plan should not decide the reading.

## Decision

1. **The work of a run is found in its distance stream** (`run-work-blocks.ts`): a 60 s rolling
   pace; samples within 20 s/km of the band's slow edge count as work, so a hill does not split a
   block; slower stretches up to 180 s are bridged in a continuous session, 30 s when the plan
   alternates repeats with recoveries; blocks under 2 min are dropped; each block is trimmed to
   where the pace first and last reached the band.
2. **The band is the one the plan's interval steps resolve to** with `resolveEnduranceTarget` and
   the athlete's threshold — the band the watch displayed, not an estimate per intensity.
3. **The prompt gets a « Bloc de travail (stream allure) » section** (lead-in, work time and pace,
   time in / slower / faster than the band, blocks), labels the average as whole-session, and two
   rules: judge a run's intensity on the work only — target held but short is SHORTER, never
   EASIER — and a numeric step target wins over a step note that contradicts it.
4. **A deterministic guard has the last word** (`run-pace-guard.ts`), like
   `applyStrengthScoringGuards`: when the work's pace is within 5 s/km of the band, an EASIER or
   HARDER verdict is replaced by the volume verdict (work, then session duration, ±15 %), the
   summary says so, a remark gives the work's figures, and the score cannot fall below the
   computed one (mean of work volume, duration and a full intensity reading).

## Options considered

- **Garmin laps.** Laps are not stored, and an athlete following a structured workout does not
  press Lap. Rejected.
- **Skip the planned warm-up duration, read the rest.** Athletes warm up longer or shorter than
  written; on this run it would have worked by luck. Rejected.
- **Prompt rule alone.** The bike rule already existed and the model still argued from the
  average for a run. A rule without a guard leaves the verdict to chance. Rejected as sole fix.
- **Stream detection + prompt section + guard (chosen).** Mirrors the bike path; the verdict that
  lowers a score is backed by arithmetic the athlete can check against his watch.

## Consequences

- On the 2026-12-05 run the reading becomes SHORTER, 77/100, « Travail : 39 min à 5:31/km, pour
  une cible de 5:20/km à 5:38/km (échauffement exclu) » — down from EASIER, 55/100.
- A run whose work really was slower than the band keeps the model's EASIER verdict untouched.
- Needs a cached stream and a run threshold pace; without either the prompt is as before.
- Block edges are heuristic to about a minute (a final surge can extend the last block).
- A Strava-only run (ADR-173) is still read on its duration alone: its computed compliance has no
  run pace reading yet.
- Existing readings are not rewritten; a session is re-read only when its analysis is requested
  again.
