# ADR-226: A season is read again every Monday, and its weeks can hold it

- **Status**: Accepted
- **Date**: 2026-12-25
- **Deciders**: SHARPIT team
- **Related**: amends ADR-133 (race demands), ADR-207 and ADR-208 (the week engine), ADR-217 and ADR-218 (rhythm and caps), ADR-084 (step races)

## Context

The audit of 21 December found that planned sessions carried 51 % of the load the season asked for, with 23 of 24 sessions done. A full season replayed week after week with the shipped engine showed why, and more:

- the plan's targets were written once and never read again;
- the rhythm was judged sport by sport, so a triathlete was a beginner in each and lost all intensity;
- caps are rounded down to five minutes, so an outing under 50 minutes could never grow by a tenth;
- a sport planned less was completed less and left the week for good: no swim for months before a full distance;
- the long day always went to the ride, so the long run never grew;
- a B race had a taper and no preparation; its week was lightened twice, by the plan and by the engine.

## Decision

1. **Every Monday the weeks ahead start over from the load held** (`season-rebase.ts`): the second heaviest of the last four weeks, one step up. Trained between 75 and 120 % of what was asked, the plan stands. Phases, race and taper never move, past weeks keep what was asked, and nothing is redrawn once the taper has begun.
2. **After two weeks off or more** the season starts at seven tenths of what was held, then regains it by up to 20 % a week before building again at 8 %. The 20 % is a judgement, kept under the Gate's own ceiling.
3. **Race demands** exist for the half and Olympic distances, the marathon and the half marathon. A B race's own peak is a point the climb passes through two weeks before it, and its last month takes the specific phase's work.
4. **Rhythm** is judged across endurance sports: eight of the last twelve weeks, the last two among them, and eight sessions in four weeks. Intensity still needs three sessions of that sport in four weeks. A single sport keeps the rule of ADR-217.
5. **Caps** grow by at least five minutes. Under 50 minutes this passes the tenth of ADR-217, by five minutes at most.
6. **Every sport of a race** keeps a session from four endurance sessions a week, and a race ridden and run gets a long run beside the long ride.
7. **Undeclared sessions** grow by one over the rhythm kept when the plan's week no longer fits in it.
8. **`GET /api/v1/training-plans/reach`** builds the season's heaviest week with the athlete's own settings, compares it with what the race asks, and names the smallest change of settings that closes the gap.

## Evidence

The founder's real log to 27 December, then 37 weeks to 12 September 2027, a fortnight's trip included:

| Setting                             | Built / asked | Heaviest week | Longest ride | Longest run |
| ----------------------------------- | ------------- | ------------- | ------------ | ----------- |
| As declared, before                 | 42 %          | 4.7 h         | 2 h 00       | 1 h 30      |
| As declared, after                  | 88 %          | 8.7 h         | 2 h 00       | 1 h 30      |
| 7 sessions, Saturday open, before   | 69 %          | 8.1 h         | 2 h 00       | 1 h 30      |
| 7 sessions, Saturday open, after    | 99 %          | 14.3 h        | 4 h 45       | 2 h 30      |
| Same, 85 % of sessions done, before | 61 %          | 8.0 h         | 2 h 00       | 1 h 30      |
| Same, 85 % of sessions done, after  | 97 %          | 10.4 h        | 2 h 45       | 2 h 00      |

« Asked » after is the rebased target, so the hours and the long sessions are the fair comparison. The simulation supposes a fit athlete every morning.

Sources for the new demands: published half and Olympic plans (TrainingPeaks), [Fokkema et al. 2020](https://doi.org/10.1111/sms.13725), [Knopp et al. 2024](https://doi.org/10.1186/s40798-024-00717-5). The hours for the two running races are our conversion from kilometres.

## Consequences

- Rebasing overwrites the targets of the weeks ahead. They are derived, and a new plan draws them again.
- The first run on a plan that ran away lowers its next weeks: honest, and visible.
- Not done: other race formats, a peak read from the athlete's target time, an athlete's own tolerated ramp.
