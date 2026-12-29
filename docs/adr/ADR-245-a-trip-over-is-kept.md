# ADR-245: A trip over is kept

- **Status**: Accepted
- **Date**: 2026-12-29
- **Deciders**: SHARPIT team

## Context

Trips, constraints and injuries were deleted the day after they ended, so that neither the plan nor the coach's memory surfaced them. The athlete looks back on past weeks and wants to see where they were. The journal analysis, which leaves the days of a trip out (ADR-140), had also lost every trip already over.

## Decision

- Only constraints and injuries are still deleted once over. A trip stays until the athlete deletes it, or their account.
- Readers that plan or speak keep their date filter: a trip over is never planned around nor told to the coach.
- `GET /api/v1/coach-memory` gives past trips in `pastTrips`, apart from `entries`: an installed app reads every entry begun as under way.

## Consequences

- Positive: a past week shows its trip; habits are read without the days away.
- Negative: trips deleted before the release are gone.

## Alternatives Considered

- **An archive table**: a move at the end of each trip, for rows the date already tells apart.
