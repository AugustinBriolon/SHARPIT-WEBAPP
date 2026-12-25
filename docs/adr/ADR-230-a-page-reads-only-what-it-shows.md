# ADR-230: A page reads only what it shows, once

- **Status**: Accepted
- **Date**: 2026-12-25
- **Deciders**: SHARPIT team
- **Related**: ADR-206, ADR-011

## Context

Measured on a week of production (time to first byte, median): `GET /api/v1/today` 1.1 s, `/api/v1/effort` 0.67 s, `/api/v1/goals` 2.8 s although its fastest answer takes 0.13 s. The processor was throttled 26 to 50 % of the time: the app opens with some twenty requests at once on one instance.

Every load reading fetched the athlete's whole history of session features: 480 rows, 304 KB of JSON, for one number each. The effort page did it three times. Goals loaded a year of activities even when every goal was a race.

## Decision

1. The database extracts the one figure (`data->>'tssScore'`), latest version per session, joined to the sessions that still exist: 11 KB, 31 ms.
2. The fitness curve and the daily entries come from one read. Day scores ask for the sixteen days they use.
3. Goals read activities only for goals that follow a figure.
4. The home page reads the athlete's snapshot once, beside everything else, instead of twice and in line.

## Consequences

- The gain in production is not measured yet: compare the same medians after a few days.
- Fewer requests at launch is the app's side: it no longer reads the neighbouring days before the page stands, nor a day the server answered under 45 seconds ago.
