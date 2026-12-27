# ADR-239: A week is chosen among many

- **Status**: Accepted, amended by ADR-240
- **Date**: 2026-12-27
- **Deciders**: SHARPIT team
- **Related**: amends ADR-201, ADR-205, ADR-210, ADR-229

## Context

The engine wrote one week and kept it, each choice made before the next was known. The long day was kept for a sport a trip forbade, a race sport was dropped, a free day stayed empty beside a week far under its load. The days an athlete really trains on were in the history and nobody read them.

## Decision

1. **Whole weeks are compared.** Every arrangement of days, long session and quality sport is laid out and sized by the same rules, 240 at most. The ten best distinct weeks go through the Gate; the cheapest is kept.
2. **What the score reads** (`week-search.ts`, table `COST`): spacing of hard, long and strength days; rest and monotony; load; the sports and balance the race asks; the length of the long outing; the weekdays the athlete keeps; declared hours, long days and preferred sports; what is already planned or in place.
3. **Never less than before.** The engine's own week is always a candidate and wins ties. Another one is refused when it trains less (unless it gives a race sport its place back), shortens the longest easy outing by more than a fifth, or climbs past the ceiling.
4. **A ceiling on the climb.** Extra load found by the search stops at 1.3 times the best of the last six weeks and 1.5 times the mean of the last four. A season's target is a hope when the athlete could not train.
5. **One or two sessions more** are tried only when the week is under 90 % of its load, no rhythm was declared, and the athlete is fully able.
6. **Adjusting** passes the plan in place: a session does not move for nothing.

No model is called: the choice is the same every time for the same athlete.

## Evidence

2,000 athletes drawn with a level, a season, slots, trips and hidden habits, judged by `week-bench.ts`, which does not use the score:

| Measure                                     | Before | After  |
| ------------------------------------------- | ------ | ------ |
| Weeks compared, median                      | 1      | 180    |
| Gap to the asked load                       | 14.7 % | 10.0 % |
| Weeks more than a quarter under their load  | 299    | 159    |
| Race sports missing                         | 191    | 64     |
| Sessions on days the athlete keeps          | 65.2 % | 73.1 % |
| Asked load really carried, by hidden habits | 57.9 % | 64.5 % |
| Weeks over 1.5 times the last four          | 13     | 11     |
| Monotonous weeks                            | 112    | 119    |
| Sessions the Gate rejects                   | 0      | 0      |

`week-search.test.ts` holds these gains as floors on 400 athletes.

## Consequences

- A week takes some milliseconds instead of a fraction of one, far under what reading the athlete costs.
- Fuller weeks are slightly more even: monotony rises a little.
- An athlete with few free days has fewer weeks to compare: one in ten has under forty.
- The costs are coaching judgement, tuned on drawn athletes, not results of trials.
- Not read yet: the hour the athlete usually trains, the weather, a trend of short nights.
