# ADR-259: A norm says where it stands, and a weight how long it took

**Status:** Accepted
**Date:** 2027-01-01

## Context

The app's Santé page draws body fat, visceral fat and VO₂max on a rule (iOS ADR 0120). The norms live here, by age and sex; the overview only sent their words. The same overview announced « +2,3 kg en deux semaines » for two weighings twenty-eight days apart: it compares with the last weighing at least two weeks old, however old that is.

## Decision

1. `HealthNorm` carries an optional `scale` (`place`, `low`, `high`, from 0 to 1) for the three markers that have a sound range on one rule. The app draws it and knows no norm.
2. The weight's sentence says the days between the two weighings.

## Consequences

- Additive: an older app ignores `scale`.
- A new norm drawn on a rule gives its `scale` here, never in the app.
