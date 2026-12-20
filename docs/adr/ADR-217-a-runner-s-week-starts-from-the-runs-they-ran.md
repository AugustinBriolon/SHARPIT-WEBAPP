# ADR-217: A runner's week starts from the runs they ran

**Status:** Accepted
**Date:** 2026-12-20
**Author:** Augustin Briolon (with Claude Code)
**Related:** amends ADR-201 (the week engine doses by load) and ADR-207 (levels); ADR-174 (a run without heart rate has no measured load); ADR-205 (the pain cap); iOS: the iPhone's time in bed is a night

---

## Context

A new athlete linked Strava from a phone, with no watch, and declared four sessions a week. Her
history was a run of about half an hour every other week at about 6:30/km, none in the four weeks
before signing up. The engine reads the athlete through their load: four weeks of it set the
week's load and the athlete's level. Her four weeks were empty, so the week took the cold start —
60 a session for the four declared, 240 — with no ceiling, since a ceiling is a multiple of the
recent load. It built a 55-minute tempo, a 40-minute and a 60-minute run, and strength: the week
of an athlete who runs twice what she ever had, with an intensity she had never trained.

Two things were missing. The engine never read the runs themselves: how often, how long, how
fast — minutes and metres, which a phone records as well as a watch. And without heart rate a
run's load is a guess (1 TSS a minute, a tempo's rate), so even a recent history would have been
misread.

## Decision

1. **The engine reads the athlete's runs of the last twelve weeks** (`sport-history.ts`): runs a
   week, weeks with a run, the longest of the last 30 days, the usual length (median) and the usual
   pace (median). Runs under eight minutes are not counted.
2. **No run is longer than a tenth over the longest of the last 30 days.** Running injuries rise
   with a single session past that (Frandsen et al., _Br J Sports Med_ 2025, 5,205 runners, 18
   months). With no run in 30 days, the cap is the usual length: the athlete is coming back. Twenty
   minutes at least. It caps every run of every runner whose runs are read, as a pain does.
3. **A runner without a rhythm yet** — not every week of the last four, not most of the twelve, not
   two a week — **gets frequency before length and length before intensity**: no hard session, and
   at most one run more than they keep a week, two at least, whatever was declared. For a runner
   alone; a triathlete's sessions are not all runs.
4. **An easy run says the athlete's usual pace** (« À ton allure habituelle, vers 6:30/km : tu dois
   pouvoir parler »): the pace they already run at, held by the talk test, not a zone from a
   threshold they never measured.
5. **A trimmed hard session stays inside its bounds.** Bringing a quality session to its floor
   could lengthen it past its cap (a 55-minute tempo under a 40-minute cap): the trim now clamps to
   the session's bounds. Found by the invariant matrix below.
6. **Watch-free sleep** (iOS): a night that no watch staged, only the iPhone's time in bed, counts
   as that night's sleep instead of none. Readiness already reads whichever of autonomic, sleep,
   feeling and load exist (Core, unchanged), so a phone-only athlete's morning rests on sleep, the
   check-in's feeling and load.

## Evidence

- The athlete's case as a fixture: before, 3 runs (55-min tempo, 40, 60) and strength for a
  240 target; after, two easy runs of 20 and 30 minutes at 6:30/km.
- An invariant matrix of 2,100 runners (a run every 28 days to six a week, 20–90 minutes, last run
  1–60 days before, 0–6 sessions declared, no phase, base, build): every run within its cap, no
  intensity and no extra session without a rhythm, nothing the Gate rejects. It found the trim
  leak (27 weeks) before it was fixed; 0 since.
- Athletes whose runs are not read build the same week: the engine suite (properties, 4,320-week
  workflow matrix) passes unchanged, and the coach audit replay is identical before and after
  (10,233 checks, 76 misses each).

## Consequences

- A runner coming back is given less than they asked; the reason is the history, said in the
  easy run's pace and in the week's two runs. The week grows as the runs come in.
- Level still comes from load. A phone-only run is still scored a minute for a TSS (ADR-174): the
  cap and the count read minutes, not that estimate, so they hold whatever the load says.
- Not done: the onboarding does not ask a level (the runs answer it); a pace zone from a best
  effort; a session RPE as load for runs without heart rate (Foster); the weekly run minutes as
  their own ceiling.
