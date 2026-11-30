# ADR-164: Coach check-ins the athlete schedules

**Status:** Accepted
**Date:** 2026-11-30
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-155 (coach inbox), ADR-159 (notifications on the athlete's clock), ADR-097 (coach is
Pro), `research/bevel-gap-roadmap.md` §5 item 4

---

## Context

The coach speaks on its own only at moments SharpIt chose:

- the morning proposal;
- a missed key session;
- the week in review.

An athlete cannot ask « every Friday morning, tell me if my legs are fresh for Saturday's long
ride ». Bevel's « check-ins » let the athlete set a cadence and an instruction; they are its
proactive layer.

Vercel Hobby runs each cron once a day. SharpIt's scheduled sync runs three times (06:30, 12:00 and
21:00 UTC), and ADR-159 holds pushes during 21:30–07:00 local quiet hours.

## Decision

- **Model.** `CoachCheckIn` holds:
  - an instruction (280 characters at most);
  - a moment, `MORNING` or `MIDDAY` on the athlete's clock;
  - ISO weekdays (empty = every day);
  - `once`, `active`, and `lastRunDay`.
- **Limit.** Five per athlete.
- **API.** `GET`/`POST /api/v1/coach/check-ins` and `PATCH`/`DELETE /api/v1/coach/check-ins/[id]`.
  Creating one is Pro (`requirePro`); reading, pausing and deleting are not.
- **Running.**
  - **When.** At the end of each scheduled sync, on the day just recomputed, with AI and health
    consent, a check-in runs if all of these hold:
    - it is due: active, on one of its days, in its moment's window, and not already run that day;
    - the athlete is Pro;
    - the rolling coach budget allows it.
  - **Windows.** Morning is 05:00–11:00 local, which takes the 06:30 UTC sync. Midday is
    11:00–17:00, which takes the 12:00 UTC sync. There is no evening moment: the 21:00 UTC sync
    falls in quiet hours.
  - **Claim.** The run day is written before the model call, so overlapping syncs never write it
    twice. A `once` check-in deactivates itself.
- **Output.**
  - The coach writes two to four sentences from the coach context and the instruction, in the
    athlete's language.
  - The message goes in the inbox (`kind: 'checkin'`, keyed per check-in and day).
  - It is pushed through `sendWhenAwake` (« Ton point de suivi », opening Coach).
  - The tokens count against the coach budget.
- **iPhone.** « Points de suivi » sits in the coach's memory: a list with each check-in's
  instruction, days and moment, and a form to add one.

## Options considered

- **Run at the scheduled syncs, two moments (chosen).** No new cron, and fits Hobby. The cost is
  that times are a moment, not a minute.
- **A free time, run on any event (app open, Garmin push).** Precise only when the athlete's
  devices happen to sync, so silent on the days they do not.
- **Local notification on the iPhone, then ask the coach on tap.** The answer would wait for the
  tap and the model, and would not be in the inbox beforehand.

## Consequences

- **Positive.** The athlete owns the coach's proactive messages. The inbox from ADR-155 gets content
  the athlete asked for.
- **Negative.**
  - Two moments only, each about a 90-minute window.
  - A check-in is skipped, not delayed, when the budget is spent.
- **Neutral.** The rows are in the personal-data export and cascade with the account.
