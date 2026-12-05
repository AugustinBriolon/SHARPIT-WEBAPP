# ADR-185: A watch workout is named from its steps

**Status:** Accepted
**Date:** 2026-12-05
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-017 (the structure is authoritative), ADR-184 (a session's words follow its
steps' band)

---

## Context

A workout pushed to Garmin carried the planned session's title. Garmin names the activity done
with it « <town> - <workout name> » and keeps about 32 characters. The coach's free titles came
back as:

- « Villevêque - Sortie Longue Course » — a 50 min tempo, with « Course » repeating the sport
  Garmin already shows;
- « Natation Technique & Tempo (Alig » and « Joigny - Sortie Longue Endurance (Genou v » — the
  parentheses cut mid-word;
- « Vélo · tempo », « Course Tempo Éclair (30 min) », « Tempo Fondamentale » — no common style,
  and sometimes a contradiction.

## Decision

1. **The workout name is written from the steps** (`workoutNameFromStructure`), never from the
   title: the work's intensity label and length — « Tempo 50 min », « Seuil 3×10 min »,
   « VO2max 6×400 m + 2 km ». No sport word: Garmin shows it.
2. **An easy session is named whole**: « Endurance 45 min », and a run of 75 min or more
   « Sortie longue 1h30 ». Strides in a footing do not name it.
3. **At most 32 characters**: when every block does not fit, the first one names the session.
4. **A threshold test keeps its title**: its protocol name is what the athlete looks for.
5. The title in the app stays the coach's; only what reaches the watch changes.

## Options considered

- **Keep the title, strip the sport word and parentheses.** Still free text, still drifts from
  the steps, still contradicts them at times. Rejected.
- **Generate the app title too.** Loses the coach's framing (« Reprise », « Genou vigilance »)
  where it is read in full. Not now.
- **Name the watch workout from the steps (chosen).** Same rule on every session, fits the
  watch, cannot contradict the band.

## Consequences

- Today's run would come back as « Villevêque - Tempo 50 min ».
- A workout already on the watch keeps its old name until pushed again.
- Names are French, as the watch-side strings already were (`SPORT_LABEL_FR`).
- A session without structure nor intensity still falls back to its title.
