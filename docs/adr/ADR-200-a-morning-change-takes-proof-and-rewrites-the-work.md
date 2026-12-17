# ADR-200: A morning change takes proof, and rewrites the work

**Status:** Accepted
**Date:** 2026-12-17
**Author:** Augustin Briolon (with Claude Code)
**Related:** extends [ADR-149](./ADR-149-a-change-of-intensity-rewrites-the-session.md); [ADR-017](./ADR-017-endurance-prescription-authoring.md), [ADR-183](./ADR-183-a-quality-runs-intensity-is-read-on-its-work-not-its-average.md), [ADR-132](./ADR-132-the-plan-gate-withholds-intensity-only-where-it-protects.md)

---

## Context

The athlete reported sessions going « from endurance to tempo » with nothing to see in the detail. Their 70
proposals since July, read against the sessions stored and the activities done:

- **Raising was the default.** 57 of 70 raised the session. The only condition was the verdict « train hard »,
  which means nothing is wrong, not that the body can take more. It proposed tempo four days in a row.
- **The load was made up.** A fixed +10 to 12 %. Two 75 min rides announced at 44 and 50 measured 75 and 77.
  Endurance rides of that length measure 47 and 52.
- **The work was not there.** The whole main part became tempo. Two runs changed this way were run at
  5:47 and 5:55/km for a target of 5:20 to 5:38: easy runs, with a tempo label.
- **The screen hid it.** Before and after carried the same text, since the steps were only rewritten on accept.
- **Easing had a hole.** A threshold session on a « train easy » day was left as planned.

---

## Decision

1. **Work is added on proof.** The verdict says train hard and every signal is in the athlete's own range:
   HRV over seven nights against the four weeks before (± 0.5 SD), last night's HRV, resting heart rate, six
   hours of sleep, training fatigue, and at most one hard day in the week, two days back. The days around
   hold no hard session, and the Plan Gate accepts it. Without an HRV range, nothing is added.
2. **Adding work means blocks.** An easy outing keeps its length and gains two or three blocks of tempo, sized
   to the sport and the time available. Too short for two, it is left alone. A strength session gains a set on
   its three main exercises, at the same load.
3. **Easing is graded.** One signal back: the intensity stays and 40 % of the work goes. Not recovered, or HRV
   low for a week: the hard work goes and the session is a quarter shorter. Rest only: half an hour at most.
4. **The load is computed** from the steps, before and after (`enduranceDose`), and scaled on the planned one.
5. **Too small to feel, not proposed**: under 10 % of stress, or under six minutes of added work.
6. **One function** (`adaptSession`) writes the proposal and the accepted session. The proposal carries what
   moves and what the body says. A session edited since is not written over: the proposal is closed.
   Both travel as figures as well as words, for a client to draw: each version's steps (`shapes`: seconds,
   and the cost of a minute, so an area is a load), and the nights behind each measure with the athlete's
   range (`days`, `low`, `high`).
7. Every session left in the day is read; the one that moves the most load is proposed, easing first. A race
   is never changed.
8. Changing the intensity by hand goes through the same rewrite, load included.

---

## Evidence

| Source                                   | What it gives                                                                                                                                                                                  |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nuuttila et al., 2022 (n = 30, 12 weeks) | Training adjusted twice a week on HRV, feel and the HR-speed index: 10 km +6.2 % against +2.9 %. Range ± 0.5 SD; a step down is −25 % volume and no hard work; a step up adds one hard session |
| Granero-Gallegos et al., 2020 (6 trials) | HRV-guided training gains slightly more VO₂max                                                                                                                                                 |
| Meta-analysis of 2021 (PMID 34489178)    | No significant effect on performance: the gain from HRV alone is small                                                                                                                         |
| Bosquet et al., 2007                     | Volume cut by 41 to 60 % with the intensity kept preserves performance                                                                                                                         |

The block sizes, the two-day gap and the one-hard-day limit are coaching practice, not trial results.

**Replay** on 89 real days (20 September to 17 December): raised on 7 days instead of 27; six hard
sessions eased or trimmed that used to be left alone. The load model gives a ride moved whole to tempo
×1.5, where the power meter measured ×1.54 and the old rule announced ×1.11.

---

## Options considered

- **Keep the rule, fix the text.** The screen would be right about a change that should not happen. Rejected.
- **Ask the coach (LLM) to rewrite.** Slower, paid, and Pro only for a reading every athlete has. Rejected.
- **Blocks, graded levers and a proof (chosen).** Deterministic, tested, the same on screen and watch.

---

## Consequences

- Far fewer raises. Days with HRV above the range add nothing either, as in the trial.
- An athlete without HRV is never raised; easing still works.
- One proposal a day: on a day with two sessions, the second keeps its plan.
- The Gate's lighter version of a refused session (`lighterProposal`) still drops its steps.
- Proposals made before this decision and still waiting are closed and read again.
