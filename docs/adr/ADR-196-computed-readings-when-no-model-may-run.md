# ADR-196: Computed readings when no model may run

**Status:** Accepted
**Date:** 2026-12-15
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-097 (AI coaching is Pro), ADR-126 (Strava data never reaches a model), ADR-173
(computed compliance), `docs/audits/2026-12-14-ai-tiers-inventory.md`

---

## Context

Each AI output now has three tiers: the server's model, the iPhone's on-device model, and none.
The on-device model failed all four outputs measured on production inputs (SHARPIT-APP
`docs/audits/2026-12-15-ai-tiers-evals.md`), so the "none" tier matters most. Until now a Free
athlete, or one who refused the AI consent, got no session compliance at all (the reading was a
Pro gate) and a teaser in place of the weekly review — while the same figures were already
computed, without a model, for Strava-only sessions (ADR-173). A sum is the athlete's own data
read back, not coaching (ADR-097).

## Decision

- **Session compliance, for everyone.** `analyzePlannedSession` decides once whether a model may
  read the session: the source allows it (ADR-126), the coach is configured, the athlete is Pro
  and has given the AI consent. Otherwise the reading is computed (`computeSessionCompliance`),
  its last remark naming why: Strava alone, or no model. Linking, the reading owed after a sync
  and `POST /planned-sessions/[id]/analyze` no longer stop a Free athlete; the rate limit stays.
- **Strength is read on its sets.** A computed strength reading comes from the prescribed against
  the realized sets (`computeStrengthReading` over `computeStrengthCompliance`): as planned, or
  different below 70; never shorter or longer, whose minutes say nothing of strength work.
- **The weekly review's figures without the text.** `GET /coach/weekly-review` gives a Free
  athlete the week's figures (`getComputedWeeklyReview`: the same `WeeklyStats` a written review
  stores, `content` empty, `computedReason: 'pro'`). A Pro athlete without the AI consent keeps
  the reviews written before and gets the figures for a week with none (`'consent'`). Writing a
  review (`POST`) stays Pro with the consent.
- **The carnet reads the same.** `/bilans` lists a Free athlete's weeks as figures with a line
  saying why there is no text (`missingTextLine`), a week with nothing planned or done left out;
  the printable week says the same in place of the coach's text.

## Consequences

- A Free athlete's sessions of the last seven days are read on the next sync (the owed-reading
  sweep), at no model cost.
- The figures and the computed compliance read the same for every tier; Pro adds the coach's
  sentences, not the numbers.
- Brick analysis and activity narratives stay model-only: they have no computed form yet.
