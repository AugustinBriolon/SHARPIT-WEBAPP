# ADR-243: A declared condition is asked about after a session

- **Status**: Accepted
- **Date**: 2026-12-27
- **Deciders**: SHARPIT team
- **Related**: ADR-124, ADR-153, ADR-241, ADR-242

## Context

ADR-241 made declared health change the week as it is written. What a session did to the condition was never asked: no question about breath, glucose or the heart, and nowhere to keep an answer. ADR-153 asks one question after a session, about a pain or a feeling.

## Decision

1. **One question per condition, three answers**: nothing, a little, a sign to act on (`health-grounds/check-in.ts`). The cycle is left out, since the journal notes it day by day.
2. **One condition at a time**: the one whose last answer was worst, else the first declared. After three quiet answers it is asked about only after a demanding session (hard as planned, effort 7 or more, or 75 minutes).
3. **A sign to act on holds the plan.** Asthma, diabetes, bones, pelvic floor, joints and « other »: nothing above endurance and the condition's own limits, for 14 days or until a better answer. Heart and pregnancy: no session at all, until the athlete answers for that condition again (`renewed`). For the heart only « feu vert du médecin » lifts it. Saving another condition changes nothing.
4. **The answer opens « Alléger la suite »**, a proposal as before. Each sign comes with one line that says who to see. Nothing is diagnosed.
5. **It travels in its own field**, `health`. Installed apps fail to decode an unknown `checkIn.kind` and would lose the rest of the status.
6. **A table of its own**, `HealthGroundCheckin`, keyed by the condition's key because saving conditions replaces their rows. It is in the athlete's export and goes with the account.

## Consequences

- The question is on the session page, not in the push.
- The questions, the signs and the 14 days were not reviewed by a health professional. They join the review still owed before the App Store.
