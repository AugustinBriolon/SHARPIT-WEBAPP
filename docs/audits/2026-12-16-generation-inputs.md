# What a generated week takes into account

**Date:** 2026-12-16
**Scope:** `POST /v1/coach/plan`, `/v1/coach/plan/jobs`, the automatic week, the insertion into the plan.
**Decision taken from it:** [ADR-199](../adr/ADR-199-what-the-athlete-declared-for-a-day-holds.md)

« Told » means the coach reads it. « Held » means the server enforces it after the coach.

| Input                                                 | Before                                      | Now                                    |
| ----------------------------------------------------- | ------------------------------------------- | -------------------------------------- |
| Trip: sports allowed                                  | Told, lost beside a shorter period          | Told day by day, held                  |
| Trip or constraint: no training, mobility only        | Told, same loss                             | Told day by day, held                  |
| Trip or constraint: lighter                           | Told                                        | Told, hard sessions made easy          |
| Injury period in the coach's memory                   | Told                                        | Told, held                             |
| Sick, paused, injured                                 | Told                                        | Told, held                             |
| Period declared after the week was written            | Nothing                                     | Held when the week is added            |
| « Week-end libre », « repos vendredi », « sans vélo » | Told, often ignored                         | Told, held                             |
| Other words of the request                            | Told                                        | Told                                   |
| Free days, hours, sport of the day, short days, gap   | Told, warnings shown nowhere                | Told, warning on the session           |
| Sessions per week                                     | Told, warning shown nowhere                 | Unchanged                              |
| Calendar, week starting later                         | Last days said « libre » without being read | Read to the last day                   |
| Calendar clash                                        | Warning on the session                      | Unchanged                              |
| Sports practised                                      | Told, held                                  | Unchanged                              |
| Session already planned, same sport and day           | Told, held                                  | Unchanged                              |
| Hard sessions side by side                            | Checked one way, against the plan only      | Checked both ways, within the week too |
| Sensitive zones, pain, medical clearance              | Told, held                                  | Unchanged                              |
| Today's fatigue and verdict                           | Held for today's session                    | Unchanged                              |
| Tired muscles                                         | Told                                        | Unchanged                              |
| Strength loads, heaviest lifted                       | Told, warning                               | Unchanged                              |
| Weekly load, race goal, phase                         | Told, warning shown nowhere                 | Unchanged                              |
| Intermediate races                                    | Told                                        | Told day by day                        |
| Equipment, personal note, past feedback               | Told                                        | Unchanged                              |
| Weather, today's meals                                | Left out on purpose                         | Unchanged                              |

## Two losses found on the way

- The coach sometimes writes « STRENGTH » as a strength session's intensity. The session was dropped
  without a word, so a week could lose all its strength work. It is kept.
- A session written for a day outside the week asked, or for no day, was accepted. It is dropped and
  logged.

## Live check

The real model, on the local dataset, with the athlete's own two trips:

| Request                  | Plans | Forbidden sessions written |
| ------------------------ | ----- | -------------------------- |
| 7 days from 18 December  | 5     | 0                          |
| 14 days from 17 December | 3     | 0                          |
| « Week-end libre »       | 4     | 0                          |
| « Sans course à pied »   | 2     | 0                          |

No session was lost between the coach's reply and the week offered. The local athlete has little
recovery data, so every session came out easy: hard sessions were not exercised live.

## Still only told

Equipment, the personal note and free wording rest on the coach alone. A hotel without a gym is
safest declared as a trip with its sports.
