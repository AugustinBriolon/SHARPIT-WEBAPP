# ADR-174: A Strava ride with power is scored from its power

**Status:** Accepted
**Date:** 2026-12-03
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-151 (muscle freshness reads each session's load), ADR-173 (a Strava-only session
gets a computed compliance reading), ADR-126 (Strava-only sessions and AI)

---

## Context

The athlete rode 75 minutes on Zwift and opened muscle freshness: every leg muscle read above
90 %, green (2026-12-03). They asked whether the page was wired to their sessions at all.

It was. The ride reached the model, with a load of 13. `Activity.load` of a Strava activity was
Strava's `suffer_score` (Relative Effort): a heart-rate scale of Strava's own, not a TSS. The
ride's power says otherwise — 131 W weighted against an FTP of 170 W, 75 minutes: IF 0.77, TSS 75.
Over the athlete's seven Strava-only rides with power since October, the stored load ran from 5 to
13 where power gives 16 to 75: about a sixth.

Every reader of that column took the figure for a TSS: muscle freshness (quads 96 % instead of
under 80 %), the weekly load the plan's checks sum, the load shown on the session. Indoor rides —
the athlete's Zwift sessions arrive through Strava only — read as rest everywhere.

## Decision

A Strava bike activity with a weighted average power, for an athlete with an FTP, is stored with
`hours × (weighted power / FTP)² × 100` as its load and as its bike metrics' `tss`
(`stravaSessionLoad`). Any other Strava activity keeps `suffer_score`, the only figure there is.
A merge into a Garmin row still fills blanks only: Garmin's own load is never replaced.

## Options considered

### Option A — Score the ride at ingestion from Strava's summary power (chosen)

- One place writes the load; every reader is right without knowing where the session came from.
- Uses fields already stored (`weighted_average_watts`, `ftpW`); no stream is read.
- The load is frozen with the FTP of the day it was synced; a later FTP change does not rescore it.

### Option B — Correct it where it is read (muscle freshness only)

- Smallest change, fixes the page the athlete was looking at.
- Leaves the weekly load and the plan's checks six times too low for the same rides.

### Option C — Convert the suffer score with a fixed factor

- Covers rides without power.
- The ratio is not a constant (5 to 13 against 16 to 75 here); a factor would invent precision.

## Consequences

### Positive

- The ride of 2026-12-03 stores 75; its quads read as worked an hour after, not as fresh.
- Weekly load counts indoor rides on the scale of the other sessions.

### Negative

- A Strava ride without power, or an athlete without an FTP, still stores the suffer score, and
  still reads low. Strava-only runs and swims are untouched.
- Rides already stored keep the old figure until they are rescored; this needs a one-off update.
- An FTP set too low inflates every ride's load, and nothing here checks it.

### Neutral

- No schema change. The Core's own stress computation (`strava-adapter.ts`) was already ignoring
  the suffer score when power is present.

## Amendment — 2026-12-14: no suffer score stored at all

The negative above is closed. `stravaSessionLoad` returns a TSS from power or `null`, never the
suffer score: `Activity.load` holds TSS only (ADR-002), as Garmin's does. A Strava run, swim,
strength session or ride without power is stored without a load, so its readers fall back to the
duration (`muscle-freshness.ts`) and the Core scores it from heart rate or pace. The Core's own
stress input (`strava-adapter.ts`, `PROPRIETARY_MODEL`) is unchanged.

The 7 rows of athlete `default` still holding a suffer score (2 runs, 2 swims, 2 strength, the
2026-10-11 ride's `BikeMetrics.tss`) were set to null in production, the old values kept in
`_backup_strava_suffer_load_20261214`.

## References

- `packages/server/src/lib/integrations/strava/strava-load.ts`
- `packages/server/src/lib/integrations/strava/strava-sync.ts`
- `packages/server/src/lib/strength/muscle-freshness.test.ts` (the ride replayed at 13 and at 75)
