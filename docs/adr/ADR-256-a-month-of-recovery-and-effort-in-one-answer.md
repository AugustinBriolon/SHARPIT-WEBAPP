# ADR-256: A month of recovery and effort in one answer

- **Status**: Accepted
- **Date**: 2027-01-01
- **Deciders**: SHARPIT team
- **Related**: ADR-255 (a month of nights), ADR-246 (the battery read from the heart), ADR-079 (the target band)

## Context

Recovery and Effort were read one day at a time: two routes, each building or reading a snapshot, and the fitness history loaded whole for every day. Turning the dates outran them. The pages are also redrawn to say what each figure means, which takes the athlete's own ranges, the sessions of the day and the scores of the days around it.

## Decision

1. **`GET /api/v1/body/days` gives thirty-one days**, ending on `until` or on the athlete's today: recovery and effort in the very shape of their own routes, the heart and the battery, five measures with their usual range, and the day's sessions.
2. **The snapshots are read as they were kept, none is built.** A day never read has neither recovery nor effort. One that cannot be read any more loses its day, not the month.
3. **One load history serves every day**: what came after a day is left out of its reading (`readEffort`).
4. **The running day is not compared for what a day adds up** (steps, stress); its night is.
5. **`/api/v1/body/series` serves `readiness` and `strain`** over as long as the snapshots were kept, one figure a day read by the database.

## Consequences

- Positive: a month costs about one day; the phone turns without asking.
- Negative: a past day shows the scores of the snapshot kept, even when a late sync would change them; opening that day alone still rebuilds it.
