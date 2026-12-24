# ADR-222: A run tires the legs, even without a load

- **Status**: Accepted
- **Date**: 2026-12-24
- **Deciders**: SHARPIT team
- **Amends**: [ADR-151](./ADR-151-muscle-freshness-is-computed-on-read.md)

## Context

After a 44-minute run at RPE 6, the athlete read every muscle as recovered. Three causes added up:

- The run came without a load, so it counted as an easy hour (50 TSS), whatever the athlete said of it.
- A run's share per TSS was so small that the quads stayed above 80 % after any run under 60 TSS.
- Sessions are stored at the athlete's wall clock written as UTC, but « now » was read in real UTC: in Paris, a run just finished stayed in the future for an hour (two in summer).

## Decision

- Without a load, the fatigue comes from the athlete's own RPE through the Foster scale the load cascade already uses (`foster-session-load.ts`); the easy hour is only left for a session with neither.
- A run puts about twice as many hard sets on the legs as before (`ENDURANCE_SETS_PER_TSS.RUN`): every stride brakes the body, which a ride of the same load does not. Rides, swims and hikes do not change.
- `GET /api/v1/muscle-freshness` reads « now » and « today » on the athlete's clock.

## Consequences

- Positive: that run reads as calves 71 %, quads 72 %, hamstrings 80 % six hours later, and as recovered two days on.
- Negative: the shares stay a judgement, checked against one athlete's sessions only.
- Nothing is stored, so past days are rescored at once.
