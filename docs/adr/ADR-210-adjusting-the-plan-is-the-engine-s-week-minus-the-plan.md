# ADR-210: Adjusting the plan is the engine's week minus the plan in place

**Status:** Accepted
**Date:** 2026-12-19
**Author:** Augustin Briolon (with Claude Code)
**Related:** extends [ADR-201](./ADR-201-the-week-is-built-by-rules-not-written-by-a-model.md); supersedes the model path of « Ajuster le planning » and its questions ([ADR-154](./ADR-154-the-coach-asks-with-tappable-answers.md) for the adjustment only)

---

## Context

After ADR-201 the week was built by rules, but « Ajuster le planning » (`POST /coach/adapt`) still asked
the model: a prompt with the coach context, 23–30 s of generation, an AI budget, the AI consent, and
questions when it lacked an answer. Two coaches could then disagree: the engine that wrote the week
and the model that adjusted it.

## Decision

The adjustment is a difference. `adjustWeek` (`lib/coach/plan/week-engine/adjust-week.ts`) asks the
engine for the week it would write today over the next seven days, as if the sessions still to do
were not planned, and turns the plan in place into it:

- same day and sport → kept, or rewritten when the effort class changes or the length is off by more
  than a quarter;
- same sport on another day → moved (one MODIFY, not a removal and an addition);
- left in the plan → REMOVE; left in the engine's week → ADD.

Done sessions and brick legs are never touched; the engine's bricks are not added (the adjustment
cannot link legs). The athlete's words and their answers are read as a generation's request
(`readFocus`). The Gate still judges every change, with the removed sessions taken out of the week
it reads; a rejected change comes back lighter or is dropped, as before.

No model runs, so the route asks no AI consent and spends no coach budget; Pro and the rate limit
stay. The response keeps its shape (one `result` event): the app is unchanged. The adjustment never
asks questions any more.

Removed with the model path: `stream-structured-generation.ts`, `normalize-coach-prescriptions.ts`,
`adaptPlanGenerationSchema` and the endurance generation schemas.

## Proof

- `adjust-week.test.ts`, on 2,000 drawn athletes: a plan the engine would write the same gets zero
  changes; a drifted plan (one session gone, the rest one easy hour) becomes exactly the engine's
  week, at most one change per session; a brick leg is never rewritten.
- `handler.test.ts`: what reaches the engine (sessions to do, bricks marked, focus with answers,
  seven days at most) and the Gate's handling of each change.
- Local database, `dev-athlete`, 15 runs: p50 23 ms, max 194 ms for the reading and the difference,
  against 23–30 s for the model.

## Consequences

- Beyond seven days the plan is left as it stands (`ADJUSTMENT_DAYS`).
- The Gate reads the athlete a second time after the engine (~0.4 s in prod); handing the engine's
  reading over is the next step if the wait ever matters.
- A choice the athlete cannot see is no longer asked; free words the engine does not read
  (« je ne peux pas mardi ») are read only through the restrictions `askedRestrictions` finds.

## Amendment (2026-12-19, first use in prod)

Tapped right after a generation, the adjustment moved the strength session from Tuesday to
Wednesday: the generated week started on Monday, the adjustment from today, and the engine lays the
days out from its start. An easy or strength session the engine only puts on another day now stays
where it is when that day holds none of the engine's other sessions and the Gate still takes it there
(`staysPut`); a hard session still moves. On 500 drawn athletes with every easy session shifted a day,
80 % were moved back before, 26 % after (a day taken, or refused by the Gate).

## Amendment (2026-12-19, read once)

The Gate now judges the changes on the engine's own reading (`prepared.engine`), as a generation
does (ADR-202): the second `buildGateContext` (~0.4 s in prod) is gone. Each adjustment logs
`[coach/adapt] timing` with every read, the difference, the Gate and the total.

## Amendment (2026-12-27, the athlete's own today and hours)

Asked at 00:01 in Paris, the adjustment read the server's UTC day and wrote the week's key session on
the day before. The window now starts on the athlete's day (`athleteTodayStart`), and so does a week
generated without a start date.

The hour given to a session with none was the first free one of the calendar from 06:00, whatever the
athlete had declared: three sessions of that week stood at 06:00 and 06:45 for « not before 07:30 ».
It now comes from the day's slots, then from the declared hours (`dayWindows`), and only an athlete who
declared nothing keeps the wide day.
