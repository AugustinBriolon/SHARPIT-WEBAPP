# ADR-152: The training week is structured, not only a list of days

**Status:** Accepted
**Date:** 2026-11-29
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-123 (intensity before days), ADR-080 (durable coach memory), ADR-097 (coaching is Pro)

---

## Context

`AthleteProfile.trainingAvailability` held the days the athlete can train, a session count and an
intensity. Everything else the athlete knows about their week — no session before 07:30 or after
20:00, remote days that suit a long ride at noon, short sessions on office days, running at the
weekend for want of a bike or a pool, a gym for strength — lived only as free text in the profile
context. The generator read it as prose, the Gate never checked it, and the onboarding and the
profile could not show or edit it. The athlete asked that what the coach already knows be set up
for them and editable in the profile.

---

## Decision

The same JSON column carries an optional structured week. No migration: every field is optional,
an athlete who declared days only reads as before, and anything unreadable is dropped on read and
on write (`normalizeTrainingAvailability`).

- `earliestStart` / `latestEnd` (« HH:mm »): no session starts before, none ends after.
- `days[weekday]`: preferred `slots`, a `length` (`long`: long sessions, a brick or a double;
  `short`: sessions that fit a working day), and `sports` to favour that day.
- `minHoursBetweenSessions`: two sessions on one day stand that far apart.
- `gymAccess` and `minGymStrengthPerWeek`: strength and mobility may use weights and machines, and
  the week holds at least that many strength sessions.

It is read in three places:

- **Coach context.** `describeStructuredWeek` writes it under « Disponibilités », one line a rule;
  the generator's `startTime` is asked inside these hours and slots.
- **Gate.** `structuredWeekRule` warns (never rejects) on a session outside the hours, a long one
  on a short day, a sport a day does not favour, two sessions closer than the gap, and a week with
  fewer strength sessions than wanted — the same severity as `availabilityMatchRule`.
- **Suggestion.** `POST /api/v1/availability-suggestion` reads the profile text and the active
  notes and preferences with the structured model, merges what it read over what is stored and
  returns it unsaved: the athlete checks it on the page and saves it. Pro, as every model call.

---

## Consequences

- The profile page « Disponibilités » edits the whole week; the onboarding keeps asking intensity
  and days and starts from what is stored.
- A day plan without slots is a preference, not a constraint: the Gate checks hours against the
  day's window, not against its slots, so a session at 18:00 on a remote day is not flagged.
- What the athlete wrote stays in the profile text: the structured week does not replace it, and
  the coach still reads both.
