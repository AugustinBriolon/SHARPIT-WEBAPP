# ADR-157: Guided threshold tests

**Status:** Accepted
**Date:** 2026-11-30
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-021 (swim estimate), FTP confidence (`ftp-confidence.ts`), positioning 2026-10-02,
`research/competitive-gap-roadmap.md` item 5

---

## Context

Every plan target is read against a threshold: FTP for the bike, threshold pace and LTHR for the
run, CSS for the swim. Most athletes' thresholds are **estimated** from their records, and an
estimate only moves when an effort happens to be maximal. Wrong zones make a plan feel too hard or
too easy, and either is a reason to drop it in the first weeks.

What existed:

- the bike's FTP was rated « vérifiée » or « plancher » (`ftp-confidence.ts`);
- the week generator's prompt asked the model to swap one bike session for a test when the FTP was
  only a floor. The model decided, the protocol was left to it, and nothing read the result back;
- run and swim had nothing.

Zing's fitness test shows that athletes accept a test day when it is guided and its result is used.

---

## Decision

Three fixed protocols, a rule for when a sport is owed one, and the result written back by the
athlete's tap.

- **Protocols** (`@sharpit/app/lib/threshold/threshold-tests.ts`), stored as structured sessions
  (they go to the watch like any other):
  - `bike-ftp-20`: warm-up, opener, then 20 min all-out. FTP = 95 % of the best 20 min of power.
  - `run-threshold-30`: warm-up, then 30 min all-out. Threshold pace = the fastest 30 min; LTHR =
    the mean heart rate of their last 20 min (Friel).
  - `swim-css`: 400 m and 200 m all-out, with the athlete's two times.
    CSS = (t400 − t200) / 2 per 100 m. The watch does not give pool splits reliably, so the athlete
    types the times.
- **Marker.** `PlannedSession.thresholdTest` (nullable column, migration
  `20261130120000_planned_session_threshold_test`). A column survives edits, a move by the coach
  and the push to the watch, and it can be queried (« last bike test », « one planned already? »).
- **When a test is owed** (`thresholdTestsDue`): the sport is practised (a triathlete counts all
  three), no test is planned, and the threshold is missing, only estimated, or measured by a test
  more than 12 weeks ago. A value typed by the athlete or synced from the watch is trusted: no test
  is pushed on it.
- **Route** (free, it is the athlete's own data):
  - `GET /api/v1/threshold-tests` returns `{ due, scheduled, results }`;
  - `POST /api/v1/threshold-tests { testId, date }` plans a test (key session, threshold intensity);
  - `POST /api/v1/threshold-tests/[sessionId]/apply` writes the measured value to the profile, plus
    a snapshot with `source = 'test'`. A swim test sends `{ seconds400, seconds200 }`.

  A done test's result is offered for 21 days, until a test snapshot of that sport is written.

- **Week generator.** When a bike test is already planned, the FTP block tells the model not to add
  another one.
- **iPhone.** « Tests guidés » in Seuils et repères lists:
  - a result to apply (« 247 W · actuelle 230 W · Appliquer à mes zones »), the two time fields for
    a swim;
  - the tests planned;
  - a test owed, with its protocol and the next seven days to put it on.

---

## Options considered

### Option A — Fixed protocols, a column marker, the athlete applies (chosen)

- **Pros:** each test always gives the same measure, read the same way. The athlete sees the change
  before it touches their zones. The marker is solid.
- **Cons:** a prod migration applied by hand before the push. Swim times are typed.

### Option B — Let the week generator place tests (as the bike prompt did)

- **Pros:** no new surface.
- **Cons:** the model decides whether and how to test, and nothing reads the result. That is the gap
  this ADR closes.

### Option C — Marker inside the structured prescription, no migration

- **Pros:** ships without a manual step.
- **Cons:** an edit that rewrites the structure loses the marker silently, so the result is never
  read. Rejected by the owner for the long term.

---

## Consequences

### Positive

- Estimated thresholds can become measured ones in one session per sport, with the result visible
  before it applies.
- Tests come back every 12 weeks, so zones follow the athlete's fitness.

### Negative

- **Deploy order:** the migration must be applied to production before this code is deployed.
  Prisma selects the column on every `PlannedSession` read.
- A bike test needs power and a run test needs the full recording; otherwise the result is « pas
  lisible ».
- Not yet placed automatically at each phase start: the athlete plans the test from Seuils et
  repères.

### Neutral

- `AthleteThresholdSnapshot.source` gains `test`.
