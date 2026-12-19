# ADR-209: A week does not wait on a rebuilt reading or on the calendar

**Status:** Accepted
**Date:** 2026-12-19
**Author:** Augustin Briolon (with Claude Code)
**Related:** extends [ADR-206](./ADR-206-a-generated-week-is-ready-in-well-under-a-second.md)

---

## Context

ADR-206 measured a week ready in 619 ms. The athlete's next generation (2026-12-19 07:16 UTC) took
2,518 ms. The timing line named two reads: the form snapshot, 2,350 ms, and the calendar, 1,991 ms.

- **Snapshot.** Today's stored reading was rebuilt because its phase narrative follows the clock. Then,
  today being low on confidence, yesterday's was built too, after it.
- **Calendar.** Google's free/busy was asked live.

---

## Decision

1. **A generation reads the snapshot as stored.** The Gate reads the decision, the conditions and the
   fatigue, not the narrative. A reading is built only when the day has none. Yesterday's is read beside
   today's, and only as stored: a past day is never rebuilt.
2. **The calendar gets 500 ms.** The last answer is kept a day (`plan-busy:<athlete>` in Redis).
   - Under ten minutes old, it is used as it is.
   - Older, the calendar is asked again and the kept answer is used if it has not replied in 500 ms. The
     late answer is still kept for the next time.
   - With nothing kept, the calendar is waited for.
   - A single check (« Ajouter », « Ajuster ») still waits for the calendar.

---

## Evidence

| Read (production, 2026-12-19 07:16 UTC) | Before   | After                                                   |
| --------------------------------------- | -------- | ------------------------------------------------------- |
| Snapshot                                | 2,350 ms | one indexed row read, not yet measured                  |
| Calendar                                | 1,991 ms | 500 ms at most once an answer is kept, not yet measured |
| Week ready                              | 2,518 ms | not yet measured                                        |

Unit tests cover the five calendar cases and the snapshot's 25 confidence pairs.

---

## Consequences

- A meeting added in the last ten minutes can be missed by a generation. The Gate still checks the
  calendar live when the week is added.
- A stored reading older than the athlete's last sync is used as it is: the rested reading (ADR-202)
  already covers a morning without its night.
