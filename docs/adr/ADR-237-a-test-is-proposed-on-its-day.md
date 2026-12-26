# ADR-237: A test is proposed on its day

- **Status**: Accepted
- **Date**: 2026-12-26
- **Deciders**: SHARPIT team
- **Related**: ADR-157, ADR-168, ADR-207, ADR-234

## Context

The guided tests (ADR-157) waited in the thresholds page: the athlete had to go there, choose a day, and take care themself of the race ahead, the long run of the day before and the hard session the test was added to. ADR-157 left the placement open. Every target of the plan hangs on these figures.

## Decision

1. **One proposal at a time**, in `GET /threshold-tests`: `proposal` names the test, why (`missing`, `estimated`, `stale`), its day and the session it takes the place of. The sport whose threshold is not known at all comes first.
2. **In the place of a hard session, never beside one.** Only a session of the same sport that was already hard is offered, so the week gains no load and no hard day. With none in the next fourteen days, nothing is proposed.
3. **A day that measures the athlete, not their fatigue.** Nothing hard and nothing of ninety minutes or more the day before, no strength and nothing hard the same day. A light week, or the one after it, is preferred; then the nearest day.
4. **Kept away from what matters.** Never in taper or race weeks, in the fourteen days before a race or the seven after; one test a week at most; at least four outings of the sport in the last four weeks; never with a protected zone the sport loads, a trip or a constraint that forbids it, nor while the athlete is paused, sick or injured.
5. **The athlete decides.** Nothing is written by the plan. A yes turns the session into the test (`replacesSessionId`): it keeps its row, day and hour. The write repeats the conditions; a session done, moved, sent to the watch or tied to a brick since is refused with 409 `SESSION_MOVED`.

## Consequences

- No migration. An app that does not know `proposal` keeps the list of ADR-157.
- The replaced session is gone: undoing means planning it again.
- A threshold the athlete typed or the watch measured is still trusted (ADR-157): someone synced from Garmin is rarely offered a test.
- The delays are coaching judgement, not results of trials on our athletes.
