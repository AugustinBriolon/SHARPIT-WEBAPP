# ADR-171: A quiet zone is asked about less, and offered for closing sooner

**Status:** Accepted
**Date:** 2026-12-03
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-068 (the zone lifecycle; its closing rule is widened here), ADR-037 (a declared
injury changes training; its question cadence is amended here), ADR-153 (the post-session
question and its four answers), ADR-100 (returning-zone rules, trend from a slope), iOS
`docs/adr/0032` (the pain scale and its thresholds)

---

## Context

The athlete's remark (2026-12-03): the zones they declared never move. The follow-up keeps asking
the same question, they keep answering that it is better, and the zone is never closed. They also
doubted that answering changed anything in the exercises proposed.

Reading the code confirmed it:

- **One exit, out of reach.** `resolutionSuggested` asked « résolue ? » only after two readings at
  exactly 0/10 covering 14 days. The post-session push offers four answers (ADR-153) and its
  « légère » is 2/10: an athlete who keeps tapping it never reaches the rule.
- **A question after every session, for good.** `reassessmentDue` asked after each realised session
  for every `ACTIVE` or `MONITORING` pain, whatever was answered before. Putting a zone under watch
  changed nothing to the cadence.
- **An impact that never eased.** A check-in without a functional impact (every push answer, most
  in-app ones) kept the impact declared at the start. A zone declared « limitante » stayed
  `protect` at 2/10.
- **Zone moves that never appeared.** Session routines looked a zone up by `bodyRegion ?? label`,
  the names a gate condition uses. A declared note carries `bodyPart` and `title`, so no warm-up or
  stretch aimed at a declared zone was ever added.

## Decision

1. **Closing is also proposed for a faint zone.** Besides two weeks at 0/10, the question is asked
   after at least two readings at 2/10 or under covering 21 days, when the stored impact is `NONE`,
   `MILD` or unset. It stays a question: the athlete closes the zone, the system never does.
2. **A quiet zone leaves the after-session question.** A zone at 2/10 or under, or under watch, is
   asked about only after a silence: 8 days when quiet, 14 days under watch. An `ACTIVE` zone back
   at 3/10 or more is asked after the session again.
3. **A faint reading eases a stale impact.** A reading at 2/10 or under with no impact given lowers
   a stored `MODERATE`, `LIMITING` or `STOPPED` to `MILD`. An impact the athlete states always wins.
4. **Routines read a declared note.** The region is `bodyRegion ?? bodyPart ?? label ?? title`.

## Options considered

### Option A — Widen the closing rule and slow the cadence from the latest reading (chosen)

Uses what is already stored: the zone's status, its latest severity and its check-ins.

- No migration, no new field, no change to the iOS payload.
- One flare (3/10 or more) restores the close follow-up at once.
- The slower beat does not grow with the length of the quiet run: 8 days stays 8 days.

### Option B — An interval that grows with the run of quiet readings

After each session, then weekly, then every two weeks, as the run lengthens.

- Closer to how a clinician spaces follow-ups.
- `ReassessmentNote` check-ins carry no severity; every caller would have to pass it, for an effect
  the status and the latest severity already give.

### Option C — Close a zone automatically after the quiet run

- No question left to answer.
- Rejected again, as in ADR-068: resolving is the athlete's statement, and a zone closed by the
  system would drop out of the plan's protection without their word.

## Consequences

### Positive

- An athlete answering « légère » after each session is asked once a week instead of after every
  session, and is offered to close the zone after three weeks.
- A zone under watch is a real step: one question every two weeks.
- A declared zone now adds its moves to the warm-up and the stretches of a run, ride or swim.
- A zone that eased leaves `protect` without the athlete having to restate what they can do.

### Negative

- The thresholds (2/10, 21 days, 8 and 14 days) are product choices, not clinical norms. They need
  a physiotherapist's review before being treated as settled.
- A zone that stays at 2/10 because the athlete under-reports is offered for closing. The 42-day
  relapse watch of ADR-068 still covers it once closed.
- Zones declared before this change gain routine moves on their next read, with no notice.

### Neutral

- Posture and mobility zones are still never asked about and keep the `correct` strategy whatever
  is answered; their lifecycle is left open (settled since by ADR-178).
- An improving trend still triggers nothing on its own (only a worsening one does, ADR-100).
- No schema change. No existing zone is modified or closed by the deployment.

## References

- `packages/app/src/lib/physical-health/zone-follow-up.ts` (`resolutionSuggested`,
  `impactAfterReading`)
- `packages/app/src/lib/physical-health/reassessment-due.ts` (`silenceThresholdDays`,
  `QUIET_SEVERITY`)
- `packages/app/src/lib/planned-session/routines/session-routines.ts` (`zoneGroups`)
- `packages/server/src/lib/queries/index.ts` (`addPhysicalCheckin`)
