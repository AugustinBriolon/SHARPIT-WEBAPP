# ADR-253: A load that cannot rise is made up for in repetitions

- **Status**: Accepted
- **Date**: 2026-12-31
- **Deciders**: SHARPIT team
- **Related**: amends ADR-233 (the strength engine), ADR-252 (the exercise list and the gear)

## Context

An athlete who squats twelve times with a 20 kg dumbbell was given 4 × 5 at 21 kg. The late base asks for five heavy repetitions, and the engine converts the load to them; but a week may only add 5 % to the best load, so the kilos stopped at 21 while the repetitions fell to five. Asked to leave two in reserve, the set left more than ten. At home the ceiling is lower still: nobody said the heaviest dumbbell, and nothing asked.

## Decision

1. **The repetitions follow the load that is written**: as many as leave the reserve asked for at that weight, by the same Epley estimate, never fewer than the week's dose nor more than fifteen. A light week, a return and a set taken to the limit keep the dose.
2. **The athlete may say their heaviest dumbbell** (`equipment.maxDumbbellKg`). At home no dumbbell exercise is written above it, by the engine or by the coach, whose session is refused with what to write instead. A gym has no such limit.
3. **At that weight a repetition is gained each time**, up to fifteen, and from twelve the way down is slow.
4. **With dumbbells whose limit is known and no load logged, an exercise starts at ten repetitions**: a set of five at an unknown light weight says nothing.
5. An app that does not know the field leaves the stored one as it is.

## Consequences

- Positive: a set is as hard as it says, whatever the dumbbells.
- Negative: at home the heavy phase of the base is less heavy than in a gym; fifteen repetitions and a slow way down do not replace load for running economy.
- The estimate drifts past a dozen repetitions: the reserve felt, once rated, corrects it.

## Alternatives Considered

- **Reading the limit from the loads logged**: the heaviest lifted is not the heaviest owned.
- **Moving to one-legged exercises at the limit**: worth adding later; the athlete's log says little of them yet.
