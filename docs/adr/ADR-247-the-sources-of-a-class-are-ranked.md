# ADR-247: The sources of a class are ranked

- **Status**: Accepted
- **Date**: 2026-12-29
- **Deciders**: SHARPIT team
- **Extends**: ADR-054, ADR-103

## Context

An athlete chose, per data class, a primary and which sources are read (ADR-054). The iPhone app now lets them drag the sources into an order. Two things stood in the way: the order after the primary was not kept, and for activities the primary only meant something for Garmin. Ranked first, Apple Health still only filled the blanks of a session Garmin had sent.

## Decision

- `enabled` is the order. `primary` is always its head, kept for installed clients. A slot saved before reads with its primary first, then the others as they were: no migration.
- `PATCH source-prefs` takes `setOrder`, the whole order of a class. A source left out is not read for it. `enable`, `disable` and `setPrimary` stay for installed apps.
- `outranks` compares a source with those that already recorded the same thing. Garmin and Apple Health replace the measures of a session recorded by sources ranked after them, and fill the blanks otherwise. The athlete's title, notes and ratings always stay. The Core counts the session of the source that leads.
- **Strava never replaces a measure, even ranked first.** A session Strava shares with a watch is read by the coach (ADR-126 only holds back Strava-only ones), so its data must not take the place of the watch's. First, it keeps what it brought when it arrived before the others, as before.

## Consequences

- Positive: the order means the same thing down to its last place, whichever source arrives first between Garmin and Apple Health.
- A new order applies from the next session on: those already stored stay as they are.
- Garmin correcting a session it shares with a source ranked before it only fills its blanks.
- Classes fed by two sources behave as before.

## Alternatives Considered

- **Strava replacing the measures, and such sessions kept from the coach**: choosing Strava first would have silently taken most sessions away from the coach.
- **A separate `order` field**: two truths to keep in step with `enabled`.
