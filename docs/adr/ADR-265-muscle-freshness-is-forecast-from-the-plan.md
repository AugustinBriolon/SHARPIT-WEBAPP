# ADR-265: Muscle freshness is forecast from the plan

- **Status:** Accepted
- **Date:** 2027-01-02

## Context

`GET /api/v1/muscle-freshness` ([ADR-151](./ADR-151-muscle-freshness-is-computed-on-read.md)) said where each muscle stood, never when it would be ready. The page that shows it lets a finger slide time (SHARPIT-APP ADR 0129). A forecast that only let fatigue fade would be wrong on any day with a session: on 2 January 2027 the athlete's quads stood at 76 % and would have read « ready tonight », with a tempo run planned at 11:15 that takes them to 47 %.

## Decision

1. **`timeline` joins the answer**: each muscle's curve from two days before the day asked to the end of the second after it, every three hours and just before and at each session.
2. **One computation for both**: past and future go through `muscle-freshness.ts`, so the forecast of a moment is what the page will say when it comes, if the plan is followed.
3. **A planned endurance session loads by its planned load**, else by its hours at its intensity, with the week engine's own factors (hours × IF² × 100).
4. **A planned strength session loads exercise by exercise**, as the sets logged do. Its effort is the one its intensity calls for, moved by how hard this athlete usually finds strength (the median of their own ratings, two points at most). Their session of 31 December, forecast this way, gives the doses it really put on each muscle.
5. **A session done is never counted twice**: one linked to an activity, or whose sport was done that day, is no longer to come. One of today whose hour has gone by is expected in an hour.
6. **What the athlete said of a muscle (ADR-158) is where its future starts from**, and fades at the muscle's own pace.
7. **Each session gives its doses, and each muscle its half-life**, for the page to say where a fatigue comes from at any moment.

## Consequences

- One query more per read, and about sixty computations over sixteen muscles: nothing is stored.
- A day gone by no longer takes what was said of a muscle today.
- The plan generator and the coach still read the present only.
