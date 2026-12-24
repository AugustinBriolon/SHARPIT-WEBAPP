# ADR-221: A day's other measures are served as series

- **Status**: Accepted
- **Date**: 2026-12-24
- **Deciders**: SHARPIT team

## Context

The iPhone app's health pages draw each measure over a week to a year. `GET /api/v1/body/series` only serves the metrics of the body overview, so nights and stress stopped at the month carried by the day's own payload, although `DailyHealth` holds them day by day.

## Decision

The route also accepts `sleepMin`, `stress` and `steps`, read from `DailyHealth`. They form their own list (`DAY_METRIC_UNITS`): `BODY_METRIC_KEYS`, which decides what the overview returns and in which order, does not change.

## Consequences

- Positive: a year of nights in one request, with no migration and no change for the apps already shipped.
- Negative: every series request reads three more columns.
- An app newer than the server gets a 400 and keeps the month it already has.

## Alternatives considered

- Adding them to `BODY_METRIC_KEYS`: rejected, the overview would send metrics the shipped apps do not know.
- A longer `history` in `/api/v1/sleep`: rejected, that payload is read every day and would grow twelvefold.
