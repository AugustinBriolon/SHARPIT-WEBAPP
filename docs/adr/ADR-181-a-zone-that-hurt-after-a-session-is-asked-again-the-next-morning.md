# ADR-181: A zone that hurt after a session is asked again the next morning

**Status:** Accepted
**Date:** 2026-12-04
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-153 (the post-session question and its buttons), ADR-180 (thresholds by tissue
and athlete; amends its « protection stays at 5/10 »), ADR-159 (notifications on the athlete's clock)

---

## Context

The pain-monitoring model (Thomeé 1997; Silbernagel 2007) lets an athlete load a painful zone up to
5/10 when the pain is back to its level the next morning and does not rise from week to week; a
pain that rises overnight means the load was too much. ADR-180 kept protection at 5/10 because the
app never asked the next morning.

## Decision

1. **The morning question.** After the morning verdict push, a zone (pain or injury, open) read at
   3/10 or more yesterday, on a day the athlete trained, is asked again: the title names the zone
   and the moment (« « Genou droit » ce matin »), the body only asks (« Après ta course seuil d'hier,
   où en est la gêne ? »), so nothing is said twice on the lock screen. It carries the post-session
   question's category and payload, filed under yesterday's last session, so the four buttons (0, 2,
   5, 8) and the answer route (`/api/v1/post-session-check-in`) are the ones already shipped — no
   iOS change. Once a day per zone, only for an athlete who takes the post-session pushes, never
   when the zone was already read that morning; the worst zone first. No emoji: it is about a pain.
2. **The answer is read as a pair.** The last two readings 8 to 36 hours apart are an evening and
   its morning (`overnightCheck`): **settled** when the morning is not above the evening and 5/10 at
   most, **rose** when it is 2 points higher or more.
3. **What it changes.** A zone at 3 to 5/10 that settled overnight is loaded progressively (the
   model's amber band), 5 included; a zone whose pain rose overnight is protected whatever its
   status or impact. Without a morning answer, 5 still protects, as before. 6 and more, a limiting
   impact and any pain in a bone stress injury still protect.

4. **The tap opens a sheet** (2026-12-04, after the mock-up): the push carries `morningCheck` (the
   zone, yesterday's session, last evening's reading) and the URL `/zones/morning-check`. The app opens
   a sheet over the current tab: the zone and the moment, last evening's reading, the 0–10 scale; then
   « Redescendue » or « Remontée » with what it changes, and « Alléger la suite » when the answer calls
   for adapting. The answer is sent as `severity` (0–10) to `/api/v1/post-session-check-in`, which now
   answers `overnight` (`settled`, `rose` or null) beside `adaptFocus`.

## Options considered

### Option A — Ride on the morning push and the post-session route (chosen)

- No schema change, no new iOS category: the morning answer is a check-in like any other.
- « Evening and morning » is read from timing, not stored: two in-app readings a day apart count
  as a pair too, which only ever relaxes an amber zone that did not get worse.

### Option B — A stored « next morning » marker on the check-in and a new category

- Exact; needs a migration and an app release for the same rule.

## Consequences

### Positive

- An athlete whose pain settles overnight keeps training the zone progressively instead of being
  held back at 5/10.
- A pain that rose overnight protects the zone at once.

### Negative

- One more push on a morning after a sore session; it comes right after the verdict.
- Readings drift by the time zone: yesterday is read as the 24 hours before the athlete's local
  midnight, not from the session's start (an activity's date is its wall clock written as UTC).

### Neutral

- Answered in the app instead of the notification, a reading still pairs by timing.

## References

- `packages/app/src/lib/post-session/post-session-check-in.ts` (`chooseNextMorningCheck`)
- `packages/app/src/lib/physical-health/zone-follow-up.ts` (`overnightCheck`, `symptomaticStrategy`)
- `packages/server/src/lib/post-session/post-session-check-in-service.ts` (`nextMorningCheckFor`)
- `packages/server/src/lib/push/athlete-notifications.ts` (`notifyNextMorningCheck`),
  `packages/server/src/lib/push/morning-push.ts`
