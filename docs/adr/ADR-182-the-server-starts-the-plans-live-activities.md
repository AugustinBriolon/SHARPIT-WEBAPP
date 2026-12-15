# ADR-182: The server starts the plan's Live Activities

**Status:** Accepted
**Date:** 2026-12-04
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-159 (notifications on the athlete's clock), ADR-170 (notification voice), SHARPIT-APP
ADR 0052 (the Live Activities in Clinique)

---

## Context

The iPhone app gains two Live Activities on the athlete's lock screen: « Séance du jour », about an
hour before a planned session, and « Jour de course », on race morning. iOS lets an app start a Live
Activity only while it is in the foreground — or the server, with a push-to-start token (iOS 17.2+).
Started from the app, the activity would show only when the athlete happened to open SharpIt that
day; the athlete chose the push (2026-12-04).

## Decision

1. **Tokens.** The app sends each push-to-start token iOS issues, per activity kind
   (`session-day`, `race-day`), to `POST /api/v1/push/live-activity-token`; `DELETE` forgets every
   token of the athlete when notifications are turned off on the iPhone. They live in
   `LiveActivityToken` (unique token, kind, APNs environment), never moved to another athlete; a
   token APNs says is gone is deleted.
2. **Sends.** `/api/cron/live-activities` runs every 15 minutes (`sendLiveActivityStarts`). On each
   athlete's own clock (`athleteTimeZone`):
   - a planned session of today with a start time, not done, a brick's first leg only, starting
     46 to 60 minutes after the run — each session falls in one run's window — gets « Séance du
     jour »;
   - a race goal dated today gets « Jour de course » in the run covering 06:00.
     Each start is claimed once in Redis (`live-activity:session:<id>`, `live-activity:race:<id>`).
3. **Payload.** `apns-push-type: liveactivity`, topic `<bundle>.push-type.liveactivity`
   (`apnsDeliveryHeaders`, `apnsTopic`), `event: start` with `attributes-type`, `attributes` and an
   empty `content-state`. The attributes are the app's Swift properties; dates are Unix seconds.
   « Séance du jour » carries the session's sport, title (else its label, « Course seuil »), length,
   whether it is a key session, and the profile of its steps only when every step is timed — a
   profile of guessed lengths would lie. It goes stale at the planned end and is dismissed 30
   minutes later. « Jour de course » carries the swim, bike and run legs of the eve's frozen
   projection (transitions left out) and the finish; without a projection, the legs are empty, never
   invented. Each start comes with an alert in the session reminder's voice (« 🏃 Ta séance dans
   60 min »).

## Consequences

- A session without a start time gets no activity: the cron has no hour to aim at.
- A race has no start time in the goal: its activity says the projection, not a countdown.
- The cron reads every token holder each quarter of an hour: two queries per athlete with a token.
  Amended 2026-12-15: that kept Neon awake about 9 hours a day (it sleeps 5 minutes after the last
  query). A full run now stores in Redis the next moment it could act: the hour before today's or
  tomorrow's next timed session, at most 30 minutes ahead between 06:00 and 22:00, else 06:00.
  Earlier runs only read Redis. A new push-to-start token clears it. A session is announced by any
  run of the hour before it (« Ta séance dans 25 min » for one added late), once.
- Quiet hours do not apply: a session starts after 07:00 or before 21:30 in practice, and the athlete
  planned it.
