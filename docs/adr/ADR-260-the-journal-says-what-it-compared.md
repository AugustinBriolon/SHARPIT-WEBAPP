# ADR-260: The journal says what it compared, on SharpIt's own recovery

**Status:** Accepted
**Date:** 2027-01-01
**Amends:** [ADR-098](./ADR-098-journal-associations-adjust-for-load-and-chance.md), [ADR-140](./ADR-140-journal-associations-read-spells-against-their-own-baseline.md) (the outcomes read, the mornings read, and what is answered; no test nor threshold changes)

## Context

Ninety days of a real journal gave « Aucune association nette » and an empty page. Two things were behind it:

1. The recovery read was Garmin's Training Readiness (`DailyHealth.recoveryScore`), which stopped coming on 2026-10-20 for that athlete: every morning since was left out. A morning with nothing noted on it was left out too, and with it the night after the last habit noted.
2. Only what passes the statistical bar was answered. Since ADR-140 that is often nothing, and rightly so; but the athlete is owed what was compared, what changes nothing, and what is missing to compare the rest.

## Decision

1. **Recovery is SharpIt's own** (`AthleteSnapshotRecord`) for an athlete it has read, Garmin's otherwise. The two are never mixed. The 7-day tests (ADR-032) read the same one.
2. **Every morning between the first and the last day noted is read**, noted or not. `daysWithSignal` still counts the days noted alone.
3. `GET /api/v1/journal/analyses` adds `habits` (`buildJournalHabitOverview`): the contrasts wide enough to draw, those flat, and the habits without days enough on one side. `isSure` is a net finding and nothing else. Habits the days cannot tell apart speak with one voice.
4. **One lead at most, and only while nothing is sure**: a gap past the findings' own minimum, plausible (never an « exploratory » pair), and under one chance in ten. It is said « à confirmer », never as an effect.

## Consequences

- Additive: older apps read `lifts`, `drags` and `leads` as before.
- What is not sure is now shown. The app draws it pale and says so; of some twenty contrasts, one or two wide ones are expected from chance alone.
- Today's habit card, the coach and the web page read the same fuller series, so an association may appear or leave there.
