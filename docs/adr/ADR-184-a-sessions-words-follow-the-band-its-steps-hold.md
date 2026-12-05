# ADR-184: A session's words follow the band its steps hold

**Status:** Accepted
**Date:** 2026-12-05
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-017 (the structure is authoritative, the description is generated from it),
ADR-183 (a quality run's intensity is read on its work)

---

## Context

A planned endurance session states its intensity four times, each written separately by the
coach: the title, the session's `intensity`, each work step's `effort` (turned into the pace or
power band the watch shows) and each step's free `notes`. Nothing checked that they agree. On the
one real athlete's plan, in one week:

- 2026-12-04 « Tempo Fondamentale », TEMPO — the title names both sides.
- 2026-12-05 « Sortie Longue Course », TEMPO, 50 min at 87.5–92.5 % of threshold speed, the step's
  note « Reste bien en zone 2, ne force pas dans les bosses ».
- 2026-12-08 « Course · Endurance », ENDURANCE, yet its only work step is 20 min at the tempo band
  and its generated description says « 20 min tempo ».

The athlete follows the band on the watch. The words then told him to run easier than the watch
did, and the compliance analysis quoted the « zone 2 » note against him (ADR-183).

## Decision

The band reaches the watch (ADR-017), so it wins; the other statements are brought in line with
it when a session is stored, in `resolveEnduranceFieldsForPersist`, the one function every writer
uses (plan generation, adaptation add and modify, the coach's create and update tools).

1. **Only a disagreement across the easy/hard line counts.** RECOVERY and ENDURANCE are easy;
   TEMPO and above are hard. « Tempo seuil » is a nuance, « tempo fondamentale » a contradiction.
   Words are matched on a short list (zone/Z 1–5, endurance, fondamentale, footing, récup, tempo,
   seuil, VMA, VO2, fractionné…).
2. **A guided step's note naming the opposite side is dropped** when the coach's prescription is
   normalized. Notes on warm-up, recovery and cool-down are left alone: they carry no band.
3. **The session's intensity follows its work** when every guided work step resolves to one
   intensity on the other side of the line. A footing with strides holds two intensities and keeps
   its own. A session stored without intensity (a threshold test) keeps none.
4. **A title naming the opposite side becomes « Sport · Intensité »** (« Course · Tempo »),
   translated at the boundary like any other title. Strength titles are never touched.
5. The generation schema tells the coach that a note never names a zone or an intensity.

## Options considered

- **Trust the words, change the band.** Two of three signals on 2026-12-05 said easy; the coach
  may have meant a long Z2 run. But words are free text: reading an intensity out of them to set
  a watch target would let a stray « récup » soften a threshold session. Rejected.
- **Reject the session and ask the coach again.** A second model call per contradiction, during
  plan generation that already takes long, for a fix that is mechanical. Rejected.
- **Warn the athlete.** He would have to arbitrate between his coach's words and his watch, which
  is the problem itself. Rejected.
- **Align the words on the band at persistence (chosen).** Deterministic, one choke point, no
  extra call; what the athlete reads matches what his watch shows.

## Consequences

- The three sessions above would be stored as: TEMPO with no « zone 2 » note; « Course · Tempo »;
  TEMPO « Course · Tempo » with its « 20 min tempo » description.
- If the coach meant an easy long run and wrote a tempo effort, the session now reads tempo
  everywhere. The error becomes visible instead of hidden, but it is not corrected.
- Sessions already stored are unchanged until rewritten; the 2026-12-08 session still reads
  « Course · Endurance » / ENDURANCE in production.
- A MODIFY that changes only the intensity, without new steps, still leaves the old structure and
  title as they were.
- The word list is French-first; an English note naming « zone 2 » is caught, other English
  phrasings may not be.
