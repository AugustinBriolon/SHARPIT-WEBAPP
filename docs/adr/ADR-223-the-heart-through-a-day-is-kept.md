# ADR-223: The heart through a day is kept

- **Status**: Accepted
- **Date**: 2026-12-24
- **Deciders**: SHARPIT team

## Context

The iPhone app colours the ring of the day by what the body did. It read that from Apple Health, where Garmin Connect writes late and little: on a day of 13,704 steps the iPhone held no heart rate and 2,324 steps. Garmin's `dailies` push already carries the heart rate of the whole day, every 15 seconds, several times a day; SHARPIT kept only the resting rate, the steps and the mean stress.

## Decision

- `timeOffsetHeartRateSamples` is reduced to 144 ten-minute means and kept in a new table, `DayHeart`, one row per athlete and day, replaced by each push. The raw samples are not kept.
- `GET /api/v1/body/heart?trainingDayId=` serves them, null where the watch read nothing. Free: the athlete's own data.
- The table follows the Garmin source setting, is part of the data export, and goes with the account (cascade).
- It feeds a drawing only: it never triggers a Core refresh.

## Consequences

- Positive: the ring shows the day as lived, without Apple Health, for any Garmin athlete.
- Negative: about 300 bytes per athlete and day; days pushed before the release have no curve unless Garmin pushes them again.
- The migration only creates a table: it can run before the code is deployed.

## Alternatives Considered

- **Garmin's `epochs`** (steps by 15 minutes): another subscription to enable, and the heart also speaks for rides and tense hours.
- **Reading the push inbox**: purged after a week, and it has no athlete link.
