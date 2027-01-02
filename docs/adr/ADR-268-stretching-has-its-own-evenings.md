# ADR-268: Stretching has its own evenings, beside the plan

**Status:** Accepted
**Date:** 2027-01-02
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-114 and ADR-115 (stretches after endurance), ADR-201 (week engine), ADR-232 (programmes), ADR-233 (strength); iOS ADR 0134

---

## Context

An athlete ticked « Étirements » expecting short, calm sessions. Beside strength and an endurance
sport the engine never read it: they got two 45-second stretches at the end of each strength session.

What the literature supports, read at the source:

- No study found shows that stretching a warm muscle tears it, nor a time to wait (Delphi, 2025).
- Stretching after effort does not speed recovery (Afonso 2021) nor much change soreness (Cochrane 2011).
- Range gains level off around four minutes a session and ten minutes a week (Ingram 2025). Its
  abstract does not say whether that is per muscle.
- Yoga and relaxation lower stress and improve perceived sleep. Nothing was found on a quarter of an
  hour of evening stretching in endurance athletes.

## Decision

1. **Beside the plan.** An evening is not a planned session: no load, no compliance, never « missed »,
   not seen by the Gate. One gone by and not done is no longer shown.
2. **Derived, not stored.** `chooseEvenings` reads the week each time. The days the athlete chose come
   first; then, in `AUTO`, the evenings after the hardest or longest endurance, never two in a row. A
   session moved takes its evening with it. Only what was said of one evening is a row
   (`EveningStretch`); the settings are a versioned JSON column of the profile.
3. **Content from the day.** The sport picks the focus, the minutes how many stretches. A place that is
   protected, or hurt at the last reading, is not stretched.
4. **The hour follows the usual bedtime**, an hour and a quarter before, and waits for a late session.
5. **Three left aside in a row** ask whether fewer would do, at most every three weeks.
6. **Strength ends with its last lift** when evenings are on. A zone programme's exercises stay.
7. **The coach may put, change or remove one evening** (`setEveningStretch`) without a card to accept: it
   weighs nothing and the same words undo it. It promises neither recovery nor prevention.

Two evenings, twelve minutes, three left aside: product choices, not values the literature gives.

## Alternatives considered

- **A planned session of mobility.** Load, compliance, the watch, the calendar and the Gate would each
  have needed an exception.
- **Storing the evenings chosen.** They would have to be moved with every change of the week.

## Consequences

- On by default for who ticked « Étirements »; off for everyone else until they ask.
- The first read of an athlete concerned writes their default settings once.
