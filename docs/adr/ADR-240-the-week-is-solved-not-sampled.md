# ADR-240: The week is solved, not sampled

- **Status**: Accepted
- **Date**: 2026-12-27
- **Deciders**: SHARPIT team
- **Related**: amends ADR-239 (points 1, 2 and 5); ADR-199, ADR-205, ADR-212

## Context

ADR-239 compared 240 arrangements at most, taken at even steps when there were more. An arrangement only chose days: which day was hard and which sport it took still followed fixed rules. The usual training hour, the nights before the week and the forecast were not read.

## Decision

1. **An exact search** (`week-solver.ts`). Each open day may hold any session the rules allow: a job (long, hard, easy, strength, mobility) and a sport. Branch and bound goes through the whole space. A branch is left only when what it already costs, plus the least its days ahead can cost, is past the weeks held.
2. **No sampling for a week.** Seven days are always searched to the end. Longer windows, up to fourteen days, hold up to billions of ways: the cheapest mixes are read first, 20,000 branches at most, with no proof of the optimum.
3. **The eight best weeks are written in full and read by the Gate.** The solver sizes sessions with a simpler model than the engine, so the optimum is that of the model; the full cost then ranks the eight.
4. **When the Gate takes the intensity off every one of them**, the search runs again with only the intensity the Gate keeps, instead of keeping a stripped week.
5. **Three new readings** (`week-conditions.ts`):
   - the hours the athlete started each sport at, for the week and the weekend, choose the start inside the declared hours: the one most past starts gather around, so noon and evening both stand;
   - half the last week's nights under six hours: one hard session at most and no session added, for a week starting within three days;
   - rain, wind, heat and frost over the next nine days cost a run or a ride on that day, more for a key session. A home trainer or a trip cancels it. The generation waits 2.5 s for the forecast, kept three hours for the city, then does without.
6. **Habits are read by sport and weekday**, the weekday alone until the sport has said enough.
7. **Facts of the day** (amended 2026-12-27, first week in production):
   - today starts an hour after the athlete's clock, and is left when nothing of it remains;
   - no swim on a public holiday when another sport can take the day: pools close;
   - a race saved before its structured fields (ADR-082) is read from its words, or the engine did not know a triathlon was ahead.
8. **What stays**: the Gate, the ceiling on the climb and the comparison with the engine's own week (ADR-239, points 3 and 4). They protect the athlete; they do not limit the search.

## Evidence

`week-solver.test.ts` writes out every week of 400 drawn spaces, over 50,000 weeks, and finds the same five best as the solver.

Same 2,000 athletes and same measures as ADR-239, never read by the score as such:

| Measure                                     | ADR-239 | ADR-240 |
| ------------------------------------------- | ------- | ------- |
| Ways to lay the week, median                | 180     | 9,737   |
| Ways to lay the week, one athlete in ten    | 240     | 297,675 |
| Race sports missing                         | 64      | 20      |
| Weeks with no clearly long outing           | 20      | 10      |
| Monotonous weeks                            | 119     | 101     |
| Coach's rules broken                        | 146     | 134     |
| Key sessions really kept, by hidden habits  | 70.2 %  | 71.1 %  |
| Gap to the asked load                       | 10.0 %  | 11.0 %  |
| Asked load really carried, by hidden habits | 64.5 %  | 63.9 %  |
| Time, median                                | 3.2 ms  | 1.5 ms  |
| Time, 95th percentile                       | 6 ms    | 13 ms   |

## Consequences

- A mix of sessions is first sized over every length it may be given. Without that bound, a week that cannot reach its load costs the same on all its days, and each had to be read: the server's tests ran past their limits on the CI's Node 20.
- The search is no longer what limits a week: the costs, the ceiling and the sizing are. A better week now comes from a better score.
- On the 4,320 workflows, mostly small weeks, the long outing is less clear: 119 weeks against 102, and 86 coach's rules broken against 70.
- The load falls a point shorter, the price of keeping the race's sports and the long outing.
- The costs are still coaching judgement: one real athlete is not enough to fit them.
- Generation makes one more call to the forecast provider, with the athlete's coordinates, as planned sessions already do.
