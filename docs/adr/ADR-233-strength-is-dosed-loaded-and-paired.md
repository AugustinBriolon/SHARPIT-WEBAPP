# ADR-233: Strength is dosed by the season, loaded from what was lifted, and paired

**Status:** Accepted
**Date:** 2026-12-25
**Author:** Augustin Briolon (with Claude Code)
**Related:** [ADR-112](./ADR-112-every-endurance-plan-carries-two-strength-sessions.md), [ADR-121](./ADR-121-a-strength-set-is-shaped-as-it-is-done.md), [ADR-201](./ADR-201-the-week-is-built-by-rules-not-written-by-a-model.md), [ADR-207](./ADR-207-the-coach-knows-every-sport-and-every-level.md), [ADR-229](./ADR-229-seasons-are-judged-as-a-coach-would.md)

---

## Context

Since the week engine replaced the model (ADR-201), a strength session was one of three fixed lists.
Run over the 4,320 workflows of the matrix, the engine on `main` wrote 17 different prescriptions.
No set carried a load, an effort or a rest; the athlete's log was no longer read by anything; owned
gear was ignored; one-sided exercises were timed for one side, so a session shown as 40 minutes took 51. An athlete who had done goblet squats at 22.5 kg was given bodyweight squats nine days later.

An audit against two US Air Force Special Warfare programmes and recent meta-analyses gave the
parts worth taking: four-week blocks with a light week, effort said in repetitions in reserve,
exercises alternated in pairs, small jumps before lifting. Their volumes were left out: they
prepare a selection, not a triathlon.

---

## Decision

1. **The season doses it** (`strength-dose.ts`). Base: 3 × 8 with 3 repetitions in reserve, then
   4 × 5 with 2 from the fifth week. Build: 3 × 5. Peak: 3 × 4. Taper: 2 × 3. The race's week holds
   mobility only. The light week of a block takes two sets in five off and never adds load. This
   replaces the phase table of ADR-229.
2. **The log loads it** (`strength-progression.ts`). The last sets are converted to the week's
   repetitions (Epley, up to 12), then raised by 2.5 % when they left the reserve asked. A tenth off
   after three weeks away or two sessions at the limit. Never above the best by more than 5 %, or
   1 kg for light dumbbells. Without a load, one repetition at a time, then a harder exercise. An
   exercise never logged is written without a figure: the athlete picks one that leaves the reserve.
3. **Each place in the session is a movement family** (`strength-builder.ts`), filled with the
   hardest exercise the athlete has the gear and the practice for. New movements: sliding and machine
   leg curl, Nordic, seated and single-leg calf raise, Copenhagen plank, external rotation, ankle hops.
4. **Pairs rest one another.** `group` on a prescription set names the exercises done in turn. Never
   the same muscle, never two that tire the back or the grip, never hard trunk work beside a squat or
   a hinge. The iPhone's guided session alternates the sets of a pair.
5. **Jumps come first**, for runners who are not novices, with no pain or returning zone in the legs.
6. **Placement.** The eve of a long session is avoided like the eve of a hard one. When the week has
   another strength session, that eve leaves the legs out; a lone session keeps them, or they would
   never be loaded. Two days running split legs and upper body.
7. **One load figure**, 0.7 a minute, planned or estimated. The logged sessions of the founder,
   scored by their effort, sit mostly between 0.67 and 1.17.

---

## Consequences

- The Gate asks for one session in build, peak and taper, none in the race's week.
- A session is at most an hour, and drops its last pairs to hold in a shorter day.
- The doses are coaching choices informed by the literature, not values it proves. Heavy loads
  (≥ 80 % of the best single) improving running economy is supported with moderate to low certainty;
  the exact sets and reserves are ours to correct from what athletes log.
- ADR-112 cites Beyer et al. (2015) for prevention: that trial treated existing tendinopathy. The
  claim that strength prevents tendon injury in healthy runners is weaker than ADR-112 says.
- Loads depend on what is logged. An athlete who logs nothing gets efforts, never kilos.
- A watch shows the exercises in order; it is not told of the pairs.

---

## References

- Llanos-Lagos et al. (2024), _Sports Medicine_ 54(4), running economy and strength training.
- Zhang et al. (2025), _Sports Medicine_, supersets against traditional sets.
- Rønnestad et al. (2010), in-season strength maintenance in cyclists.
- AFSPECWAR Pre-Accessions Manual and 8-Week Calisthenics Program.
