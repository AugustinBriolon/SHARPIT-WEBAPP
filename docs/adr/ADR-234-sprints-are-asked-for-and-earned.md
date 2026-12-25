# ADR-234: Sprints are asked for, and earned

- **Status**: Accepted
- **Date**: 2026-12-25
- **Deciders**: SHARPIT team
- **Related**: ADR-017, ADR-115, ADR-201, ADR-205, ADR-212, ADR-229

## Context

The plan held no work faster than VO2max. Short sprints keep speed and leg stiffness in an endurance athlete; the evidence for a faster race is weak, and hamstring and calf strains are the price of doing them badly. An eight-second effort also broke several readings: the engine rebuilt it as three-minute repeats, the watch got a pace target, the audit failed it, and three easy-feeling sprint sessions made the real hard sessions longer.

## Decision

1. **Off unless asked for.** `TrainingAvailability.sprints` is `strides` or `hills`; absent, the plan holds neither. No migration: it is an optional field of a stored blob.
2. **Two products.** Strides, 4 then 6 × 20 s at the end of an easy run, keep the run easy and its length. Hill sprints, 4 to 10 × 8 s with 2 min 15 s of walk, are a session of their own. Hills only: the slope keeps top speed, and what the hamstrings take, lower. Flat, flying, bike and pool sprints are not written.
3. **Earned.** Three stride sessions done before the first sprint, then one or two sprints more each time, and a step back after sixteen days without.
4. **Prepared.** Twenty-five minutes before the first sprint: easy running, drills, three build-ups. The stop rule is on the sprint step itself.
5. **It takes the place of a hard run and never adds one.** A week keeps another hard session, none the day before or after, and no leg strength the day before or the same day. Base weeks, every other build week; never in peak, taper, race or light weeks, nor in the fourteen days before a race. Never for a novice, an irregular runner, a reduced capacity, or a protected or returning zone that running loads. The Gate reads the week again and a refusal leaves it as it was.
6. **Stored as VO2MAX with `focus: 'SPRINT'`.** Every protection of a hard session applies without a new intensity value. Its load stays honest, about thirty points: planned and measured agree, and the rules protect, not an inflated number.
7. **Read as what it is.** No target on the watch, steps in seconds, the watch name « Sprints 8×8 s ». No pace or power verdict, a longer recovery is never a gap, and how a sprint session felt says nothing of the athlete's hard work.

## Consequences

- Doses, caps and delays are coaching judgement inside published ranges, not results of trials on our athletes.
- **No sprint workout has been run on a real watch.** The payload is tested; an eight-second step, its alerts and Auto Pause during a standing recovery are not.
- An app version that saves the availability without knowing the field turns the option off.
- The athlete says they have a hill by choosing it; nothing checks.
