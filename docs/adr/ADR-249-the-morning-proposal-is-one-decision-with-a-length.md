# ADR-249: The morning proposal is one decision, with a length the athlete chooses

- **Status**: Accepted
- **Date**: 2026-12-29
- **Deciders**: SHARPIT team

## Context

ADR-248 drew the proposal in the coach as well as on Today. The athlete then met the same question three times (Today, its page, the coach), could only take the advised length or the plan, and could not take an answer back. Told how they felt, the coach answered in words while the card kept its first figures. The server also dropped the drawing of the session on its way to `GET /api/v1/today`.

## Decision

- An outing made shorter comes with **every length it can take** (`lengthChoices`), each a whole session worked out by the same function as the advice: its steps, its load, and the day's effort it leads to. They are frozen in the decision with the session as it stood (`before`). Strength, and work added at the same length, keep the one change advised.
- `POST /api/v1/morning-recalibration/action` takes `durationMin` with `accept`, and `undo`. **An answer can be given again**: always worked out from the session as planned, never from the eased one. An answer is refused when the session was edited or done since.
- **A decision is still never rewritten** (ADR-006): another answer expires the old one and creates its successor, whose id is returned. Purposes and changes shown on a session no longer read an expired decision.
- `GET /api/v1/today` adds `lengths`, `advisedMin` and `strain`, and `morningAnswer`: what was decided today, on every device.
- The coach gets `setMorningLength`, in a talk opened on the morning only. It writes nothing: it returns the length the card moves to, and the athlete accepts it there.
- The morning notification carries `decisionId` and the category `MORNING_PROPOSAL`, for two buttons. Its words still name no figure nor direction: a lock screen is read by others.

## Consequences

- Positive: one question, asked once, answered in one place, and open to a change of mind.
- Negative: a decision weighs a few kilobytes more, and changing one's mind leaves one row each time.
- A change accepted before this ADR has no `before`: it cannot be taken back.
- The effort shown counts what is done plus this session, not another one still to do that day.

## Alternatives Considered

- **Scaling the drawing in the app**: what the athlete reads would no longer be what the plan gets.
- **A route that computes a length on demand**: a wait under the finger, for eight small results.
- **Letting the coach write the length**: two ways to change the plan, one of them unseen.
