# ADR-258: A session's start is the clock on the wall, whoever writes it

**Status:** Accepted
**Date:** 2027-01-01

## Context

`Activity.date` holds the athlete's wall clock written as UTC: Garmin, Apple Health, Strava and the live strength route all store it so, and days are read from its UTC components. Two places did not follow. `POST` and `PATCH /api/v1/activities` stored the instant the app sent, so a lift at 17:52 in Paris stood at 16:52. And the iOS app showed every start in its own zone, so a Garmin session at 17:52 read 18:52. Each hid the other: sessions written by hand looked right in the app alone.

## Decision

1. The two routes read the start through `withWallClockStart`: one that carries its offset is kept as written, one in UTC is placed on the athlete's clock. App versions already out send UTC and are corrected with no update.
2. The iOS app reads and asks for starts as a wall clock (iOS ADR 0119).
3. The 22 sessions the athlete had written by hand, and their session observations, were moved once in production, after a copy of both (`backup_20270101_manual_activity`, `backup_20270101_manual_observation`). None changed day. The demo and review accounts, seeded at midnight, were left alone.

## Consequences

- An app version from before shows a hand-written session an hour or two late, as it already did for Garmin's.
- A new route that writes an activity must store the wall clock.
