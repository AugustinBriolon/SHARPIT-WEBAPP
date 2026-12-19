# ADR-211: A hiker's week holds an easy hike

**Status:** Accepted
**Date:** 2026-12-19
**Author:** Augustin Briolon (with Claude Code)
**Related:** extends [ADR-201](./ADR-201-the-week-is-built-by-rules-not-written-by-a-model.md), [ADR-208](./ADR-208-bricks-second-sessions-and-public-holidays.md)

---

## Context

Hiking was a recorded sport (`ActivityType.HIKE`: Garmin, Apple Health, load factor 0.8) but not a
sport an athlete could say they practise, and the week engine never planned one. ADR-208 left it out.

## Decision

- `hike` joins the complementary practiced sports (« Randonnée »). The coach may then propose `HIKE`
  (`coachActivityTypesForPracticed`), so the Gate's practiced-sports rule admits it, and the plan and
  adjustment schemas accept the type. Practising only `hike` does not bring strength in.
- The engine plans **one easy hike** a week (`withAHike`): length by level (90 / 120 / 150 / 180 min),
  on a weekend day with no endurance session — beside a strength session only for a level that takes
  two sessions a day — else a free weekday that is not short; only on a day no trip or declared plan
  narrows (`Day.anySport`), and only if the week keeps two days without a session.
- Never in a taper or race week, with a pain that loads running, or below full capacity.
- Its load (0.8 a minute, as Plan estimates it) is set aside before the other sessions are sized, and
  its minutes count as easy time for 80/20, so it never costs a key session. The Gate still decides:
  it is shortened step by step down to an hour, and when it does not fit at all the week is built as if
  there were none, its load not lost.

## Proof

- `week-extras.test.ts`: a hike on a free weekend day accepted by the full Gate; none without the
  sport or in a taper; the other sessions the same days, sports and intensities as without it.
- Properties (`hike` now in the drawn sports), 10,000 athletes: 32/32 (declared windows found a hike on
  a trip day; fixed with `anySport`).
- Workflow matrix with a `run+hike` profile: 4,320/4,320, including « a hike is easy, one a week,
  never before a race ».
- Coach audit: on the previous population, unchanged (10,250 pass / 61 fail, 99.4 %): nothing moves
  for an athlete who does not hike. On the new population, 99.3 %; 200 of 1,028 hiker weeks hold a
  hike, and 12 check failures fall in them (mostly a long session shortened by the hike's reserve).

## Consequences

- The coach chat may propose a hike to a hiker (its session tools and cards take `HIKE`, the Gate's
  practiced-sports rule decides). The MCP connector is read-only and already reads every activity type.
- A hike is not sent to a watch and carries no steps.
- The audit counts a hike as easy time for 80/20 only; its other checks ignore it.
