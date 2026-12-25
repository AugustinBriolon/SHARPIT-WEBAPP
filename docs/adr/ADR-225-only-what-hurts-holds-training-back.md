# ADR-225: Only what hurts holds training back, and the effort said counts

- **Status**: Accepted
- **Date**: 2026-12-25
- **Deciders**: SHARPIT team
- **Related**: amends the Core freeze for these rules; ADR-212 and ADR-213 (declared zones), ADR-205 (the week engine's reading of capacity), ADR-217 (load without heart rate)

## Context

The founder's verdict read « Récupère » seven days in a row (19 to 25 December), with readiness between 52 and 86 and low fatigue. The cause was a posture note, « Épaules enroulées vers l'avant », saved at 5. The Gate already ignored posture and mobility; the Core did not, and a rule in the Gate had been written around it.

Taking posture out exposed a second fault. A `LIMITED` capacity changed nothing to a hard day while a `REDUCED` one, a lighter state, made it easy. Posture notes had kept the capacity at `LIMITED` on all 68 days read, which hid it.

Session effort (RPE) never reached the load either. A session is scored when it is recorded; the effort is said later and nothing scored the session again. 108 strength sessions carry the sport's constant.

## Decision

1. Posture and mobility are traits. `canLimitTraining` in the Core says so once, and the physical-health model, the condition features and the Gate read it.
2. A zone under 1 in 10 is quiet and leaves the full capacity.
3. The worse the zone, the lower the day: reduced turns a hard day into a careful one (`TRAIN_SMART`), limited into an easy one, unable or blocked into recovery. It is the scale the week engine already used.
4. An effort said for a session scores that session again and invalidates the loads that read it.

## Evidence

- The eight days blocked by the note, replayed on their stored states: three hard, five easy, none in recovery.
- Six other hard days since 19 October, with a zone between 1 and 1.8, become careful ones.

## Consequences

- Sessions already scored keep their load until they are extracted again.
- A posture note still appears in the conditions; it no longer limits a day.
