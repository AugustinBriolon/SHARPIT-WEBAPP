# ADR-161: « Pas utile » on a coach answer, with why

**Status:** Accepted
**Date:** 2026-11-30
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-117 (coach turn traces), `research/bevel-gap-roadmap.md` §5 item 2

---

## Context

Nothing tells us which coach answers fail. `CoachTurnTrace` records cost, timing and outcome, but
no judgement. `AthleteFeedback` holds free text written from Paramètres.

The most frequent complaint about Bevel's AI coach in its App Store reviews (about 140 of 500 recent
US and FR reviews mention the coach) is « generic », « stale », « slop ». Bevel answers it with a
ten-reason feedback sheet on each answer.

## Decision

- **On the iPhone.** A long press on a coach answer offers « Pas utile ». It opens a choice of six
  reasons:
  - inexact;
  - données périmées;
  - pas sûr;
  - à côté de la question;
  - le ton;
  - autre.

  An optional note can be added.

- **On the server.** `POST /api/v1/coach/answer-feedback` takes
  `{ conversationId, messageId, reason, note? }`.
  - It stores one `CoachAnswerFeedback` row per answer: a second tap replaces the first.
  - It keeps the answer's text as it was read.
  - It refuses an answer that is not in the athlete's own conversation (404).
- **Privacy.**
  - The rows are in the personal-data export and cascade with the account.
  - They are deleted with their conversation.

## Options considered

- **A new table (chosen).** It is queryable by reason and joins to traces by conversation and time.
  It is one additive migration.
- **`AthleteFeedback` with a context string.** No migration, but the message id, conversation and
  reason would be packed into one string.
- **A rating field on `CoachTurnTrace`.** Traces are not keyed by message id, and they are
  diagnostics, not athlete data.

## Consequences

- We can count reasons per week and read the failing answers next to their traces.
- Nothing reads the rows automatically yet. The coach quality review reads them by hand.
- **Falsifiable aim (roadmap):** within 4 weeks, at least 5 % of answers rated, and the top reason
  points to one fixable context gap.
