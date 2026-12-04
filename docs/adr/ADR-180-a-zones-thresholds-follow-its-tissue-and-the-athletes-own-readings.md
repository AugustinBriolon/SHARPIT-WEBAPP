# ADR-180: A zone's thresholds follow its tissue and the athlete's own readings

**Status:** Accepted
**Date:** 2026-12-04
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-068 (zone lifecycle), ADR-100 (trend from a slope), ADR-171 (quiet zones, closing),
ADR-178 (posture and mobility upkeep); evidence in `docs/research/zone-thresholds-evidence-2026-12-04.md`

---

## Context

ADR-171 and ADR-178 set one value for everyone: closing offered after 21 days of two readings at
2/10 or under (or 14 days at 0), a 42-day relapse watch, a trend that moved on one point, upkeep at
one corrective exercise a week. The athlete asked where those numbers come from and how to set them
for one athlete. The literature review (references in the research note) found:

- **0–2/10 as « quiet »** is the pain-monitoring model's safe band (Thomeé 1997; Silbernagel 2007).
- **Two readings prove little**: one NRS reading moves by about 2 points on its own (Childs 2005). A
  real change is 2 points or 30 % of the starting pain (Farrar 2001; Salaffi 2004).
- **Healing and re-injury timing depend on the tissue**: a hamstring strain recurs mostly in the
  first month back (van der Horst 2016); an ankle sprain stays fragile about a year (Hubbard &
  Hicks-Little 2008; van Rijn 2008); a bone stress injury is rehabilitated pain-free and takes 12–14
  weeks back to running (Warden 2014; Hoenig 2023). 42 days fits only a muscle.
- **Mobility gains are lost within four weeks** of stopping (Willy 2001); two or three sessions a
  week keep them (Rancour 2009).
- **No study sets how often to ask** an athlete about a pain.

## Decision

1. **A zone has a tissue**, read from its words (`zoneTissue`): bone, ligament, tendon, muscle, or a
   joint / non-specific pain. The injury's word wins over the place (« entorse du genou » is a
   ligament); an injury at the ankle with no other word is a sprain.
2. **Closing** is offered after at least **three** quiet readings covering the tissue's window:
   muscle 21 days, tendon and ligament 42, bone 28 at 0/10, joint 21. For a muscle or a tendon the
   window is half as long again after a reading at 6 or more, and again after one that limited
   training. The impact must still be none or mild.
3. **Relapse watch** by tissue: muscle 60 days (90 after one that stopped training), tendon 180,
   ligament 365, bone 180, joint 42. `getTrainingZoneNotes` reads a year back and keeps each closed
   zone for its own window.
4. **A bone stress injury is protected at any pain**, not from 5/10.
5. **The trend's threshold is the athlete's**: noise σ from their successive readings, a detectable
   change of 2.77 σ (2 before four readings, capped at 4), a meaningful change of max(2, 30 % of the
   median of the first three). Worsening is said from max(1.5, min(meaningful, detectable));
   improving needs max(meaningful, detectable).
6. **The question's beat**: a quiet zone (≤2/10) is asked every 7 days, every 14 once no reading has
   been above 2 for 28 days. A pain at 3 or more is still asked after each session.
7. **Upkeep of a posture or mobility zone** is two or three sessions a week, not one.

## Options considered

### Option A — Derive everything from what is stored (chosen)

- No migration and no new question: the tissue comes from the words, the noise from the readings.
- A zone named vaguely (« douleur ») falls back to the joint windows, the most neutral.

### Option B — Ask the athlete the tissue and add a next-morning check

- Exact, and the next-morning check is what lets the pain-monitoring model allow 3–5/10.
- A new question in the declaration and a new push each morning after a session: kept for later.

## Consequences

### Positive

- A sprain or a tendon is no longer offered for closing after three weeks, nor forgotten after six.
- A bone stress injury is never loaded while it still hurts.
- An athlete whose readings jump by a point no longer reads « en aggravation » on every other answer.

### Negative

- Closing is offered later than before for every zone (three readings, longer windows).
- The tissue words are French and partial; an unplaced zone takes the joint windows.
- Protection stays at 5/10, not the model's 6, because the app does not ask the next morning (since amended by ADR-181, which asks it).
- Every value is anchored on the literature but not validated for this use; a physiotherapist's
  review is owed. The load guardrail (closing only once the zone's load is back to ~80 % of before)
  is not built: the app does not yet know which load a zone takes.

### Neutral

- No schema change; no zone is modified by the deployment.
- Supersedes the closing rule of ADR-171 (decision 1) and the relapse window of ADR-068.

## References

- `packages/app/src/lib/physical-health/zone-thresholds.ts`
- `packages/app/src/lib/physical-health/zone-follow-up.ts` (`resolutionSuggested`, `resolvedRecently`,
  `zoneSeverityTrend`, `isLimiting`)
- `packages/app/src/lib/physical-health/reassessment-due.ts` (`silenceThresholdDays`)
- `packages/server/src/lib/queries/index.ts` (`getTrainingZoneNotes`)
