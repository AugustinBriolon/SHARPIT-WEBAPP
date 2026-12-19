# ADR-206: A generated week is ready in well under a second, and says where its time goes

**Status:** Accepted
**Date:** 2026-12-19
**Author:** Augustin Briolon (with Claude Code)
**Related:** [ADR-202](./ADR-202-the-week-answers-every-profile-setting.md), [ADR-204](./ADR-204-the-engine-builds-with-the-rejecting-rules-only.md)

---

## Context

The engine builds a week in about 0.07 ms, yet `POST /api/v1/coach/plan/jobs` took 3.6 s warm and 6.1 s
cold in production. Nothing said which read or step took the time.

---

## Decision

1. **One timing line per generation.**
   - `[coach/plan] timing` gives every read of the athlete (the Gate context's twelve, plus the history,
     profile and goals), the engine and the recorded decisions.
   - `[coach/plan/jobs] timing` gives the job's stages: preparation, generation, ready write, push, and
     `readyAfter`, the time the athlete actually waits.
   - The timer is the coach context's `createSourceTimer`.
2. **Load history over the window the Gate reads.** `loadDailyTrainingStressEntries` took the whole history
   (every activity and session TSS since the first) and now accepts `since`. Each day's entry is that day's
   alone, and the Gate looks back at most 49 days from a Monday in the window (ADR-203). The Gate context
   reads from 56 days before its window (`GATE_LOAD_LOOKBACK_DAYS`). The property « a trimmed history is
   judged as the whole one » holds on 10,000 athletes.
3. **No serial reads.** The calendar's busy blocks wait only on its two settings, and strength bests on
   nothing, so both now run beside the other reads.

---

## Evidence

Production, the athlete's own generation (2026-12-19 05:13 UTC, after decision 2, before decision 3):

| Step                                                                                    | Time                                                 |
| --------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Reading the athlete (the slowest read is planned sessions, 202 ms; load history 201 ms) | 437 ms                                               |
| ↳ of which serial after the parallel reads: busy blocks 168 ms, strength bests 53 ms    | 221 ms                                               |
| Engine                                                                                  | 17.6 ms                                              |
| Gate and recorded decisions                                                             | 71 ms                                                |
| Ready write                                                                             | 90 ms                                                |
| **Ready for the athlete**                                                               | **619 ms**, against 3.6 s warm and 6.1 s cold before |
| Push « Ta semaine est prête », after the week is ready                                  | 1,209 ms                                             |

Decision 3 removes the 221 serial ms. It is not yet measured in production.

---

## Consequences

- The app finds the week on its next poll of the job, about a second apart: polling, not the server, now
  bounds what the athlete feels.
- Every later change to generation can be judged on the timing line instead of on guesses.
