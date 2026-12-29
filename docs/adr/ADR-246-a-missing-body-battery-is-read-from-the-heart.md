# ADR-246: A missing Body Battery is read from the heart

- **Status**: Accepted
- **Date**: 2026-12-29
- **Deciders**: SHARPIT team

## Context

The app shows the battery of the day on its first page. Garmin's `stressDetails` push (ADR-244) may be late, off in the portal, or absent for a watch that does not measure it. The Energy Bank (ADR-079) has no real course: between two readings it draws a straight decline from readiness.

## Decision

- When a day has no Body Battery, `GET /api/v1/body/heart` gives one computed from the heart of the day (ADR-223), with `batterySource: 'sharpit'` instead of `'garmin'`. The app never calls it « Body Battery ».
- `estimateDayBattery` (Core): asleep, 10 points an hour less what a heart above rest takes off; awake, 2.5 points an hour plus 20 times the share of the heart-rate reserve to the power 1.5; nothing while the heart rests. The level carries over from two days before, or from the last level the watch gave.
- It is computed on read and never stored, nor used by readiness or strain.

## Calibration

Fitted on one athlete's seven days of heart (2026-12-22 to 28). No day holds both curves, so the target was the evening level the watch used to give them for the same stress and sleep (regression on the 30 days before the cut, residual 7.6 points). Root mean square gap: 3.7 points; waking levels from 53 to 100.

## Consequences

- Positive: a Garmin athlete always has a battery, with a course that answers their sessions and their night.
- Negative: rates fitted on one athlete, against an inferred target. To refit once days hold both curves.
- An athlete without Garmin has no `DayHeart`, so no battery.

## Alternatives Considered

- **The Energy Bank's series**: no course to show.
- **Filling `DailyHealth.bodyBattery`**: a computed value would pass for a measure in readiness, the journal and the coach.
