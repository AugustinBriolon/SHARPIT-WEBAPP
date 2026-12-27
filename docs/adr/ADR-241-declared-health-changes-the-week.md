# ADR-241: Declared health changes the week

- **Status**: Accepted
- **Date**: 2026-12-27
- **Deciders**: SHARPIT team
- **Related**: amends ADR-124; ADR-201, ADR-068, ADR-225

## Context

ADR-124 gave each health ground its rules as text for the model that wrote the week. Since ADR-201 no model writes it. Of the 25 stages an athlete can declare, 14 changed nothing (controlled asthma, osteoporosis, stable diabetes), and the other 11 only capped intensity: a runner with a vertebral fracture was still given runs. The cap itself had a hole, as the race effort inside a long outing kept its endurance label.

Two more answers were lost. A figure to reach (100 m in 1:45) changed nothing in the week. An athlete whose declared injury stops training got an empty week and « Aucune séance exploitable », which did not say why.

## Decision

1. **Stages carry limits that code holds** (`HealthLimits`), taken from the rules and sources the catalogue already named: no running, no endurance, no jumps, no loaded hinge, a 15-minute warm-up, short outings, low impact first. The week engine and the strength builder read them; the Gate refuses a barred sport whoever proposes it.
2. **A line for the athlete** goes with the outings (`advice`): glucose before and after, a gentle start.
3. **No race effort in the long outing** while a doctor's word is owed.
4. **A figure weighs on its sport** as an asked preference does, and takes the hard session when no race does.
5. **An empty week names its cause**: the zone and its level, the status, or the days.
6. **A guest may delete the zone it wrote**, so an answer corrected before sign-up replaces the first.

## Consequences

- Limits follow the catalogue. They were not reviewed by a health professional, and that review is still owed.
- Still open: a question about the condition after a session, editing the grounds after onboarding, the cold for asthma, the load of an irregular cycle.
- A pain at 5/10 or more still empties the whole week, even when a sport spares the zone. Changing that rule is left to a decision of its own.
