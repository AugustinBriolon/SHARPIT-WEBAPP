# ADR-214: A zone reading says when it was felt

**Status:** Accepted
**Date:** 2026-12-19
**Author:** Augustin Briolon (with Claude Code)
**Related:** amends ADR-181 (next-morning check), ADR-068 (zone strategies); follows ADR-213; iOS ADR 0078 (zone screens rebuilt on their mock-ups)

---

## Context

The pain-monitoring model the zone strategy follows (Thomeé 1997; Silbernagel 2007) reads pain
**during** a session (up to 5/10 is acceptable) and the **next morning** (it must be back to
where it was). The app never asked when a pain was felt. ADR-181 guessed it from the clock: the
last two readings 8 to 36 hours apart were taken as an evening and the morning after, whatever
they were.

Three more gaps showed while reading the code:

- The Gate and the week engine rebuilt each zone's strategy without its readings, title or
  notes (`sensitiveZonesFrom` dropped them). On 20,000 drawn histories they disagreed with the
  app's own strategy 2,170 times (10.9 %): a morning that rose was protected on the zone page and
  loaded by the plan; a tendon kept a muscle's relapse window.
- Deleting a zone left its engine mirror (`Condition`) behind, still read by the snapshot.
- A reading could not name the session it followed.

## Decision

- `PhysicalCheckin` gains `moment` (`WAKING`, `DURING`, `AFTER`, `REST`), `activityId` and
  `plannedSessionId` (nullable, additive migration). A linked session is kept only when it is the
  athlete's own. The engine's observation takes the matching context and the session.
- `overnightCheck`: when the last readings carry a moment, the check is the latest « au réveil »
  reading against the latest « pendant » or « après la séance » reading 4 to 36 hours before it
  (rose ≥ 2, settled ≤ the evening and ≤ 5). Readings with no moment keep the clock's rule exactly.
- `momentAlarm`: the latest reading, in the last 72 hours, said during a session above 5/10, or at
  rest at 4/10 or more (an irritable zone), protects the zone.
- `sensitiveZonesFrom` hands the zone's readings, title, region and notes to `zoneStrategy`: the
  Gate, the week engine and the app read one strategy.
- `/api/v1/sensitive-zones` adds each reading's `moment` and `sessionTitle`, each zone's `alarm`
  (`during-effort`, `at-rest`, `overnight-rise`) and `overnight`, and `recentSessions` (done in the
  last three days, planned and not done) to tie a new reading to.
- Deleting a zone deletes its `Condition` and observations in the same transaction.

## Proof

`zone-moments.properties.test.ts`, 10,000 histories per property (deterministic seed):

| Property                                                          | Result                          |
| ----------------------------------------------------------------- | ------------------------------- |
| Readings without a moment: `overnightCheck` equals ADR-181's rule | 0 / 10,000 off                  |
| A morning risen 2 points over the session before it is protected  | 0 missed                        |
| Pain above 5 during a session, in the last 72 h, is protected     | 0 missed                        |
| A worse latest reading never eases the strategy                   | 0 eased                         |
| Gate / week engine protect exactly what the app protects          | 2,170 / 20,000 apart before → 0 |

Measured on the same draws: 1,765 histories are protected now that were not before (a morning that
rose after a session, a pain at rest of 4 or more).

## Consequences

- A resolved tendinitis now keeps its six-month relapse watch in the Gate (ADR-180): one Gate test
  that assumed the old, wordless read was split in two.
- Readings given before today carry no moment and are read as before.
