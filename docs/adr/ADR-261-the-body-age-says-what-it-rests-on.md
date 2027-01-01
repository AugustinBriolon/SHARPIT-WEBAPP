# ADR-261: The body's age says what it rests on, and until when

**Status:** Accepted
**Date:** 2027-01-01
**Amends:** [ADR-166](./ADR-166-biological-age-v2-blood-markers-and-confidence.md) (what is answered; the estimate does not change)

## Context

The app draws the age of the body as rings, and says who spares them: a pulse of 48 against 71 for a man of that age. Only the years came with the estimate. And the estimate stops, without a word, ninety days after the VO₂max it rests on was read: the athlete's own would have gone on 8 January.

## Decision

1. A contribution carries the `value` read, the `reference` mean it is held against, and for the VO₂max `usableUntil`, the day it grows too old.
2. The resting heart rate's norm carries the `average` for the athlete's age and sex, so that the pulse page says it to an athlete without Pro too.

## Consequences

- Additive: an older app ignores them.
- The limits stay here (`CONFIDENCE_BY_READING_AGE`): the app counts days, it knows no rule.
