# ADR-248: The morning proposal is answered in the coach

- **Status**: Accepted
- **Date**: 2026-12-29
- **Deciders**: SHARPIT team

## Context

The coach's inbox (ADR-155) announced the morning proposal with a fixed sentence and a button to Today. The athlete's remarks, 2026-12-29: the button left them on whatever page was open in that tab, the message never changed once the proposal was answered or withdrawn, and every morning piled up in the same conversation.

## Decision

- The app draws the proposal in the coach itself, from `GET /api/v1/today`, and answers it there through the same route as Today. A new proposal opens a new conversation.
- A question asked in front of it carries the `morning-brief` subject, which already gives the coach the proposal.
- `GET /api/v1/coach/inbox` adds `kinds`, in the order of `recent`. The app leaves `morning` out of the count: its mark follows the proposal, so answering it anywhere clears it.
- The inbox message is still written, for the versions already installed. Its words no longer name a page.

## Consequences

- Positive: one proposal, read live wherever it shows, answered where it is read.
- Negative: the inbox conversation keeps a line per morning proposal until older versions are gone.
- What was answered is kept on the iPhone for the day only; the plan is the record.

## Alternatives Considered

- **A card stored in the message**: it would age like the sentence did.
- **A conversation per morning, written by the server**: empty threads in the history for proposals nobody discussed.
