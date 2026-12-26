# ADR-224: The watch names the sport

- **Status**: Accepted
- **Date**: 2026-12-25
- **Deciders**: SHARPIT team

## Context

Garmin's Activity API names about 120 sports. SHARPIT files each under one of seven types, the ones it plans, loads and keeps records for. A football match became `OTHER`: its name was lost, and so were its distance, its heart rate, its top speed and its calories, since only running, cycling, swimming and hiking have a metrics table.

## Decision

- `Activity.sport` keeps Garmin's own key, lower case and without its version suffix (`soccer`, `tennis`, `trail_running`). `Activity.measures` keeps, as JSON, what the watch measured whatever the sport.
- Both are for display (muscle freshness and the Core's heart rate read them since [ADR-235](./ADR-235-every-sport-counts-for-form-and-muscles.md)). `Activity.type` is unchanged and stays what load, records, the plan and the coach read.
- The names and the signs of the sports live in the app, which falls back on the type for a key it does not know.
- Spellings filed as `OTHER` by mistake are corrected: road, downhill and enduro biking, BMX, casual and speed walking, rucking.

## Consequences

- Positive: a session shows as what it was; a new Garmin sport needs no server change.
- Negative: a corrected road ride now counts in the load, as it should have.
- The migration only adds two nullable columns: it can run before the code is deployed.

## Alternatives Considered

- **More values in `ActivityType`**: every switch on the type, the plan's included, would have to answer for sports it never plans.
- **A metrics table per sport**: the same handful of measures, dozens of times.
