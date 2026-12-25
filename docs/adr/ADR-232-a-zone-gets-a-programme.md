# ADR-232: A zone gets an exercise programme

- **Status**: Accepted
- **Date**: 2026-12-25
- **Deciders**: SHARPIT team
- **Related**: ADR-037, ADR-068, ADR-178, ADR-180, ADR-214, ADR-231

## Context

A declared zone was protected or mentioned, never treated. Posture and mobility zones promised that « strength works on it » while the week engine read none of them.

## Decision

1. Thirty problems have a written programme (`rehab-programmes.json`): what can be hoped for, signs that need a doctor now or soon, three phases of exercises, what to do with each sport, when to give up, and sources.
2. The app proposes up to three and asks what it feels like. It never names the athlete's problem.
3. The signs to see a doctor are read before the first exercise. A suspected stress fracture gets no exercise. Neither does a pain at 6/10 or more, one that stopped training, or one felt at rest.
4. The phase of a pain comes from its readings: a week at 3/10 or less opens the second, a week at 2/10 or less the third, a flare steps back. A pain already quiet starts at the second phase at most. A stiffness or a build moves on after four, then eight weeks.
5. A build is strengthened, not straightened. Adult bone does not change shape with exercise, the text says so, and no angle is ever scored.
6. The followed programme is stored on the zone (`programmeId`, `programmeStartedAt`, both nullable). Strength and mobility sessions give it up to three exercises, in the place of the last stretches. An exercise that loads another protected zone is left out.
7. Exercises carry their catalogue id. One without a picture stays out of the generated plan and is never matched by name.

## Consequences

- **A physiotherapist's review is owed before this reaches other athletes.** Doses, self-checks, phase thresholds and warning signs are a careful synthesis of published guidance, much of it read as abstracts. None of it has been validated for this use.
- Whether an athlete did their exercises is not counted yet.
