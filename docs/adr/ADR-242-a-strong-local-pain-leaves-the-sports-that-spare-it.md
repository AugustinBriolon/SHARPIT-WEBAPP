# ADR-242: A strong local pain leaves the sports that spare it

- **Status**: Accepted
- **Date**: 2026-12-27
- **Deciders**: SHARPIT team
- **Related**: amends ADR-225; ADR-068, ADR-212, ADR-241

## Context

The Gate rejected every session as soon as one condition that affects training read 5/10 or more. A knee at 5/10 took away swimming and range work with the runs, and the week came back empty. The block was as wide for a knee as for a fever.

## Decision

1. **From 5 to under 8, a local pain is spared, not a reason to stop.** It must be in a region the catalogue knows, and must not have made the athlete stop. The Gate rejects the sports that load it (`PHYSICAL_HEALTH_ZONE_SPARED`), a hike counting as a run. The rest of the body reads as limited: endurance at most, no hard session.
2. **From 8, everything stops**, and also when the athlete said the pain made them stop, when an assessment says unable, or when the place is unknown. The athlete's own figure can only make the reading stricter.
3. **The engine reads the same zones** (`Preferences.spared`): barred sports never enter the week, and strength already skips exercises that load a protected zone. When no sport is left the week holds range work.
4. **Each outing says why it is gentle**, and to stop if the pain rises.

## Consequences

- The day's verdict in the app does not change: at 5/10 it still says to recover.
- The thresholds were chosen with the athlete, not by a health professional. They go into the physiotherapist's review still owed.
