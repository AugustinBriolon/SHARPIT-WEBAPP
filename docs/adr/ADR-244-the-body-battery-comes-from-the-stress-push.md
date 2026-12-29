# ADR-244: The Body Battery comes from the stress push

- **Status**: Accepted
- **Date**: 2026-12-29
- **Deciders**: SHARPIT team

## Context

The Body Battery has been empty since Garmin moved to the Developer Program (ADR-105, 2026-10-24). That ADR read the Health API as giving only what was charged and drained. The `stressDetails` summary carries the level itself, every three minutes (`timeOffsetBodyBatteryValues`, Health API §6.5), and SHARPIT dropped that push.

## Decision

- `stressDetails` is handled: the latest level goes to `DailyHealth.bodyBattery`, as before October.
- The curve is kept on the ten-minute slots of the heart (`DayHeart.battery`) and served beside it by `GET /api/v1/body/heart`.
- Readiness is corroborated by the day's peak when there is a curve. Read on the last level, the morning's readiness fell each evening as the battery emptied.
- The push never wakes the Core: the dailies sent with it at every sync already do.
- The stress samples of the same push are not kept.

## Consequences

- Positive: the level is back for every Garmin athlete whose watch measures it, with its course through the day.
- Negative: the days between 2026-10-24 and the release stay empty (no backfill on the Starter tier). `stressDetails` must be enabled for the push URL in Garmin's portal.
- The migration only adds a column with a default: it can run before the code is deployed.

## Alternatives Considered

- **A table of its own**: a second row a day with the same key, the same source rule and the same export.
- **Feeding the Energy Bank with it (ADR-079)**: the Energy Bank stays SHARPIT's own score.
