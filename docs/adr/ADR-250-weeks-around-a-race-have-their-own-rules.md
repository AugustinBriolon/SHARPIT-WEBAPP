# ADR-250: The weeks around a race, an illness or an absence have their own rules

- **Status**: Accepted
- **Date**: 2026-12-30
- **Deciders**: SHARPIT team
- **Related**: amends ADR-084 and ADR-207 (step races), ADR-095 (the plan horizon), ADR-199 (declared status), ADR-226 (the season read again), ADR-240 (the week is solved)

## Context

The engine writes a good ordinary week. A coach reading its output on 30 December refused the others:

- **Race week.** Of 144 simulated triathlon seasons, 79 race weeks left out a sport of the race and 65 had no swim. The week is sized by its load, a quarter of a usual one, and the bench only counted a missing sport from three endurance sessions.
- **After a race.** A race already run was dropped before the engine read the races. The rule « the day after a race is easy » therefore never applied to a Sunday race: the automatic week after a full distance opened with 55 minutes of running at threshold. The three easy days of a B race were lost the same way. The horizon then stopped, since the plan's race was behind.
- **After an illness.** The days ill were closed, and their load crammed into the days left. The iPhone never asks for an end date, so the real case, going back to « Actif », changed nothing at all.
- **After an absence.** One week missed was not read as a return: the season asked one step over the load held, and the week after was the heaviest of the plan (12.8 h after a missed one of 11.6 h).

## Decision

1. **Transitions are days, worked out once** (`plan-gate/transition.ts`) from the athlete's races, run or to come, and from the status history. The engine and the Gate read the same windows, so neither the chat nor the morning can put back what the week left out.
2. **After a race**, by distance, days without running then days with nothing hard nor long: sprint and up to 12 km 1 and 3; Olympic and half marathon 3 and 7; half distance 5 and 14; marathon 7 and 14; full distance and ultra 10 and 21. A C race keeps the day after only; a B race keeps three days up to the Olympic distance, the whole recovery above.
3. **After an illness**, as many careful days as days ill, two to seven: the first half under 45 minutes, the second easy.
4. **After an absence** (a week under half the load held, which nothing had asked to be light) or a recovery of a week or more: seven tenths of the load held, no VO₂max, and no work at the race's effort. This was already written in `knowledge/absence-and-pain-playbooks.md`. The season is redrawn from the same figure.
5. **The week of the season's race is a fixed pattern**, not a search (`race-week.ts`): one reminder of each sport of the race first, whatever the load says, then the eve's activation, then mobility. It rests two days out.
6. **The horizon goes on for twelve weeks after the race**, on the load held, and asks for the next goal once, the day after the recovery ends.

No model runs, no migration, and no new rule in the Gate: the windows are read by the declared status rule.

## Evidence

The same 144 seasons after the change: no race week leaves out a sport. The day after a full distance: 4.3 h in the week, no run, nothing over 45 minutes. After a missed week: 8.6 h. The properties of ADR-203 draw races and illnesses, and hold on 2,000 athletes.

**These lengths are coaching conventions, not thresholds a study proved.** They have not been judged on real athletes.

## Consequences

- Positive: the weeks an athlete judges a coach on are written on purpose, and tested by name (`transition-weeks.test.ts`).
- Negative: an athlete who recovers faster is held back; only the Gate's limits can be argued with, by hand in the plan.
- A race left in the goals but not run still opens its recovery: moving or deleting the goal closes it.
- A race week may pass a very small weekly target, up to 70 of load, to keep its sports.
- Reminders inside easy sessions hold up to ten minutes at the race's effort: the « easy is easy » audit allows it in that week only.

## Alternatives Considered

- **A heavier penalty in the solver for a missing sport**: the week's load still left no room for three sessions.
- **Asking about fever or cough on the way back**: the athlete set the state to be one touch, with no question.
- **A new Gate rule**: the count of rules is told on the site, and this one says the same thing as the status rule: what state the body is in.
