# ADR-199: What the athlete declared for a day holds, whatever the coach writes

**Status:** Accepted
**Date:** 2026-12-16
**Author:** Augustin Briolon (with Claude Code)
**Related:** [ADR-005](./ADR-005-plan-safety-gate-placement.md), [ADR-120](./ADR-120-today-names-a-trip-the-plan-no-longer-fits.md), [ADR-132](./ADR-132-the-plan-gate-withholds-intensity-only-where-it-protects.md)

---

## Context

A generated week held a ride on 21 December and a swim on the 23rd. The athlete had declared a trip
from the 21st to the 27th with running, strength and mobility only.

- The prompt kept one window for the whole week: the strictest, when it covered three days or more. A
  single day without training on the 19th won, was dropped as too short, and the trip went with it.
- The Gate had no rule for trips, constraints or the athlete's status. Only the coach's chat did.
- Its warnings on hours, free days and the sport of a day were about the plan, and no screen shows those.

The audit of every input is in [2026-12-16-generation-inputs](../audits/2026-12-16-generation-inputs.md).

---

## Decision

1. **The Gate refuses what a declared period forbids** (`declaredWindowRule`): a trip, a constraint or
   an injury. A sport left out or a day without training takes the session out. A lighter period turns
   a hard session into an easy one. It applies to a generated week and to an adjustment.
2. **The Gate reads the status** (`activityStatusRule`). Sick or paused until a date: no session up to
   it. With no end said, or injured: no hard session.
3. **The prompt carries a line a day** (`formatDayFrame`): each `dayOffset` with its own rules, instead
   of date ranges for the model to work out.
4. **A plain refusal in the request is a rule too** (`askedRestrictions`): « Week-end libre », « repos
   vendredi », « sans course à pied ». Other words stay the coach's to read.
5. **A warning about a session is shown on it** (`proposalIndexes`).
6. **The week is checked again when it enters the plan.** The athlete's is refused with the sessions
   named; the automatic one goes in without them.

---

## Options considered

- **A firmer prompt alone.** In live runs « Week-end libre » still lost two times in three to the days
  usually trained. Rejected.
- **Ask the coach again when the Gate takes a session out.** Doubles the wait. With the line a day, no
  forbidden session was written in the 14 final live plans. Kept in reserve.

---

## Consequences

- A session taken out is not replaced: if the coach ignores the frame, the week is lighter.
- A refusal that names a kind of session (« sans course longue ») is not enforced, on purpose.
- « Ajuster le planning » gets the Gate's rules but not the line a day.
