# ADR-212: A zone coming back is loaded by steps, not protected

**Status:** Accepted
**Date:** 2026-12-19
**Author:** Augustin Briolon (with Claude Code)
**Related:** amends [ADR-205](./ADR-205-the-week-passes-an-expert-coach-audit.md); follows ADR-068 (zone strategies) and ADR-100 (zones coming back)

---

## Context

Two weeks of the athlete's own plan held no hard session. The cause was a left knee pain declared on
2026-10-23, still open but set to 0/10 with no functional impact on 2026-12-16. ADR-068 reads such a
zone as `progressive`: « load it, gradually ». ADR-100's Gate rules let it reach threshold and warn
above. The engine (ADR-205) treated `progressive` like `protect`: no intensity, no long outing, 75
minutes at most and a fifth of the sport's weight. It was stricter than the doctrine it follows.

The same week told each easy run it was there « pour assimiler les séances clés », with none in it.

## Decision

- The engine splits the zones: `zones` (protect) keep ADR-205's rules; `easing` (progressive) load
  their sport by steps: one hard session a week in it, at threshold or under (a VO2max or race
  effort becomes threshold), no outing past 90 minutes (`EASING_LONG_MAX`), and 0.6 of the
  sport's weight.
- An easy session in a week with no key session says that it builds endurance on its own.
- The coach audit's pain checks read protected zones only; a new check, « returning-zone-by-steps »,
  holds the three limits above.

## Proof

- `profile-coverage.test.ts`: a knee at 0/10 with no impact gets one hard run, at threshold or
  under, no run past 90 minutes (fails on the previous engine); a knee at 5/10 gets none; a week
  with no key session never mentions key sessions.
- Properties on 10,000 athletes 23/23; workflow matrix 4,320/4,320; Gate, engine and coach handler
  suites 354/354.
- Coach audit: « returning-zone-by-steps » 100 % (16 drawn weeks, 5 replay weeks); overall 99.3 %
  drawn, 99.8 % replay, as before.

## Consequences

- The athlete's next week can hold a threshold run. The Gate's ramp warning (+10 % a week on a zone
  coming back) still applies.
- A pain that comes back is set above 0 by the athlete and the zone is protected again at once.

## Amendment (2026-12-19, the next week in prod)

The next week still held no hard session. The engine read the knee twice: the athlete's note (0/10,
no impact → `progressive`) and the snapshot's copy of it (severity inferred at 0.2, capacity
REDUCED, no functional impact → `protect`), and the protected copy won. A declared zone is now the
athlete's own word on that zone: a snapshot condition with the same name, or the same region on the
same side, is left out (`zoneConditionsOf`, shared by the engine and the coach audit). Undeclared
snapshot pains still count. The test reproduces the prod case and fails before the change; matrix
4,320/4,320, properties 23/23 on 10,000 athletes, audit 99.8 % replay and 99.3 % drawn, unchanged.

## Amendment (2026-12-19, the week after the fix)

The athlete's next week held a tempo run (Gate: confirmation asked, capacity REDUCED). Its « Sortie
longue » ran 45 minutes, inside a reduced window and a run-only trip. A long session under its
sport's long floor (`BOUNDS[type].long[0]`: an hour running, an hour and a half riding, 45 minutes
swimming) is now named and counted as an endurance session (`relabelShortLongs`), not a key one.

## Amendment (2026-12-19, the Gate reads it too)

The engine read the declared knee, the Gate did not: `limitingSignals` still counted the snapshot's
copy (REDUCED), so the tempo asked for confirmation. `limitingSignals` now takes the declared zones
and leaves out the snapshot's copy of a quiet one (`quietDeclaredZones`: progressive, or not
affecting training; matched with `sameZone`, now shared in `sensitive-zones.ts`). The Gate, the
engine and the audit read capacity the same way. A declared zone that still hurts, and an undeclared
snapshot pain, keep limiting.
