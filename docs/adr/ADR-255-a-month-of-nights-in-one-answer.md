# ADR-255: A month of nights in one answer

- **Status**: Accepted
- **Date**: 2027-01-01
- **Deciders**: SHARPIT team
- **Related**: ADR-040 (v1 projections), ADR-254 (the night's reading)

## Context

The phone read each night alone. `GET /api/v1/sleep` builds the day's snapshot and reads three months of nights every time, and a finger turning the dates was faster than the answers.

## Decision

1. **`GET /api/v1/sleep/nights` gives thirty-one nights**, each in the very shape of `/api/v1/sleep`, ending on `until` or on the athlete's today.
2. **One read of the database for all of them** (`loadSleepMonths`): the nights, sessions, journal and heart of the whole span, then pure computation. `/api/v1/sleep` goes through the same function for its one reading, so both say the same.
3. **No snapshot is built for a night gone by.** What comes from the day's recovery (the recovery note, its confidence, tonight's bedtime) is null there.

## Consequences

- Positive: a month costs about what one night did: a tenth of a second of computation, some 50 KB before compression.
- Negative: two routes carry the same payload; a field that needs the snapshot must be allowed to be null in the month.

## Alternatives Considered

- **Sending the raw nights and computing on the phone**: the ranges and the effects would be written twice.
- **Reading more neighbours ahead, one by one**: more calls, and still late for a quick finger.
