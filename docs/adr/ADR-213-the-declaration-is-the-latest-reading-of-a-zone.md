# ADR-213: The declaration is the latest reading of a zone

**Status:** Accepted
**Date:** 2026-12-19
**Author:** Augustin Briolon (with Claude Code)
**Related:** follows ADR-068 (declared zones), ADR-180/181 (zone thresholds, overnight check), ADR-212 (declared zone over its snapshot copy); iOS ADR 0077 (one-page zone report)

---

## Context

A declared zone (`PhysicalNote`) has a mirror in the Physical Health Engine (`Condition`), which the
snapshot, the web's « Le corps » page and the coach read. The engine infers each condition's
severity from its readings (`ConditionObservation`) only, and the server writes the inference back
onto the `Condition` row. Check-ins become readings; the zone form's own answer never did.

So a zone declared and never checked in read 0. In prod on 2026-12-19, 4 of the 7 open declared zones
were read at least one point off their declaration — the athlete's shoulders, declared at 5/10 in
September, read 0 and `NEW`. ADR-212 made the week engine and the Gate prefer the declaration; the
engine's copy itself stayed wrong for every other reader.

The engine is Core and frozen. Its rule is sound (time-decayed readings, a flare rules the day,
relief has to last); its input was short of the athlete's word.

## Decision

- The server's condition repository (`PrismaConditionRepository.findAllForInference`) hands the
  engine the note's current level as one more reading (`withDeclaredReading`) when the athlete
  said it after their last check-in — the zone form saved more than a minute after the last
  reading, since a check-in rewrites its note in the same request. A declaration made after the
  day being read, or without a level, adds nothing.
- Core is untouched; the reading is built where the engine's input is assembled.

## Proof

`infrastructure/physical-health/declared-reading.test.ts`: the prod shoulder case, the same-write and future cases, and three
properties on 10,000 drawn histories (deterministic seed):

| Property                                                   | Without        | With  |
| ---------------------------------------------------------- | -------------- | ----- |
| Read below what the athlete declared                       | 4,899 / 10,000 | 0     |
| Read above anything said in four weeks                     | —              | 0     |
| Nothing said in four weeks → reads the declaration exactly | —              | 0 off |

Prod, open declared zones read ≥ 1 point off their declaration: 4 / 7 before (2026-12-19); to be
counted again once the snapshot refreshes on the deployed code.

## Consequences

- A declared pain is never under-read by the snapshot, the web page or the coach.
- The engine may still read a declaration of 0 above 0 while recent readings were higher: relief has
  to last (Core's rule, kept). The week engine and the Gate already follow the declaration (ADR-212).
- Prod data: the athlete's coach note « Reprise progressive après pause pro », open until 2099, was
  ended on 2026-12-18 (backup `_db-backups/athlete-travel-context-default-2026-12-19.json`).
