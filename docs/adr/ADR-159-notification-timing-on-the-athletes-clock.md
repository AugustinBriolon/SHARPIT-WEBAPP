# ADR-159: Notifications timed on the athlete's clock, with quiet hours

**Status:** Accepted
**Date:** 2026-11-30
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-079 (target strain), ADR-095 (plan horizon), ADR-096 (English copy), ADR-153
(post-session check-in), ADR-155 (coach inbox)

---

## Context

A review of every push found them timed on the server's clocks, not the athlete's: « Dommage pour
hier » waited for 11:00 UTC, the weekly review for Sunday 18:00 UTC, the morning verdict for 5 a.m.
in the server's own zone, and training days were read in `Europe/Paris` whatever the athlete's
calendar said. Nothing kept quiet at night: the 21:00 UTC sync could say « Séance dans la boîte » or
« Garmin s'est déconnecté » at 23:00 in Paris. The stored `morningTime` was never read. A failed
APNs send kept its Redis claim, so the news was lost. A session done and the day's target reached by
the same sync made two pushes. The two « Ta semaine est prête » pushes (the week asked for, the week
the plan horizon wrote) had the same title, and the first ignored the athlete's preferences.

---

## Decision

- **The athlete's clock.** `athleteClock` (`lib/push/quiet-hours.ts`) reads the athlete's zone
  (`athleteTimeZone`, the linked calendar's, else `Europe/Paris` — one constant, the core's
  `DEFAULT_TRAINING_DAY_TIMEZONE`) and gives their day and minute. The missed-session gate (11:00),
  the weekly review slot (Sunday 18:00), the morning verdict and the day each push speaks of use it.
- **Quiet hours, 21:30–07:00 local.** A push that can wait — session done, source to reconnect,
  weekly review, day's target, missed session — goes through `sendWhenAwake`: at night it is held in
  a Redis list (`push:deferred:<athlete>`, two days at most) and sent by `flushDeferredPushes` at the
  next slot: the first scheduled sync after 07:00, or the morning verdict when it goes out. Without
  Redis (local development) it is sent at once. The morning verdict, the plan horizon (06:00 UTC) and
  a week the athlete asked for are not held.
- **`morningTime` drives the verdict.** The verdict goes out once the night is read and the
  athlete's chosen minute has passed (5 a.m. when none is chosen); the late cron fallback respects it
  too (`BEFORE_MORNING_TIME`). The athlete sets it in Paramètres → Notifications. No badge: the
  verdict is read, not handled.
- **No push lost.** When no device received a push (sent 0, failed > 0) its claim keys are deleted,
  so the next sync tries again — as the morning push already freed its day.
- **One push per sync.** The orchestrator announces after the day is recomputed: « Séance dans la
  boîte » carries the day's target when the same sync reached it (and claims its key), so the
  target's own push stays silent.
- **Distinct titles.** The plan horizon's week is « Ta prochaine semaine est prête / t'attend »;
  the week asked for keeps « Ta semaine est prête », now behind the « Rappel de séance » switch (as
  the horizon's are) and claimed once per job.
- **Copy.** Every title and body was rewritten in the coach's voice: one fact, one action, a body
  of 90 characters at most, French then English.

---

## Consequences

- The weekly review written by Sunday's 21:00 UTC sync (22:00–23:00 in Paris) now reaches the phone
  on Monday morning with the first sync; the coach's inbox has it at once.
- A chosen `morningTime` earlier than the night's arrival changes nothing; a later one can delay
  the verdict until the next trigger after it (a sync, an Apple Health upload, the 09:30 UTC cron),
  since Vercel Hobby runs each cron once a day.
- `trainingDayIdNow()` elsewhere still reads Paris: only the notification paths read the athlete's
  zone. Moving the whole server to it is a separate change.
