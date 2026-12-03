# ADR-170: A notification states a fact, under one topic emoji

**Status:** Accepted
**Date:** 2026-12-03
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-159 (notifications on the athlete's clock, amended here for the wording),
ADR-153 (the post-session question), ADR-096 (server copy follows the athlete's language),
iOS `docs/adr/0044` (an Apple emoji names a thing), `docs/design/DESIGN_LANGUAGE.md` (no
motivational micro-copy)

---

## Context

The athlete asked for a full audit of what SharpIt sends (2026-12-03): some notifications read as
irrelevant and badly written, the water reminder first (« Combien d'eau ce matin ? »). They wanted a
friendlier voice that stays serious, said emojis were welcome, and asked for a recommendation.

The audit read the copy in the code (20 notifications: 7 written on the iPhone, 13 on the server),
the athlete's journal in production since 2026-11-01 and the send logs:

- The journal reminders ring every day. Over 27 days the athlete logged water on 21, caffeine on 6
  and mood on 3.
- The water reminder is placed only while nothing is logged that day, yet its title asked a
  question (« how much? ») that cannot be answered from the lock screen.
- Five bodies ended on « Touche pour… », which says what a notification already is.
- « pour être frais » agreed in gender, against the verdict glossary's own rule.
- Every notification opened the page it speaks of, except the evening wind-down reminder, which
  opened Résumé while the bedtime it announces is on Sommeil.
- Nothing records whether a notification is opened, so no wording can be compared with another.

The rule so far (iOS `CLAUDE.md`, the athlete's call of 2026-10-04) was a coach's voice with no
emoji. The app itself has used Apple emoji to name things since iOS ADR 0044.

## Decision

1. **A title states a fact or an action.** It is never a question the athlete cannot answer from
   the notification. The post-session question stays: its four buttons answer it (ADR-153).
2. **One emoji at most, first in the title, as the topic's icon.** 💧 water, ☕ caffeine, 🙂 mood,
   🌙 wind-down, ✅ session done, 🎯 day's target, 📊 weekly review, 📅 a week of the plan, 💬 a coach
   check-in. Never in a body, never in place of a word, never a cheer (🔥, 💪, 🎉).
3. **No emoji where the news is a verdict or a setback:** the morning verdict, a missed session, a
   pain question, a disconnected source, an answer that did not go through. The session reminder
   keeps its validated title, which already opens on its subject.
4. **A body says why it matters or what to do next**, in the coach's voice (« tu », plain, every
   figure true). No « Touche pour… », no exclamation mark, no praise for its own sake, no guilt, no
   gendered agreement.
5. **A notification opens the page it speaks of.** The wind-down reminder opens Sommeil (`/sleep`);
   a push `url` naming a page pushed from Résumé (`/sleep`, `/nutrition`) opens that page.
6. **A server title read through `englishDeep` carries its emoji in its `copy-en.json` key**, since
   the English copy is looked up by the French string.

The verdict glossary (`verdict-copy.ts`) is not reworded here: the Résumé card reads the same
strings.

## Options considered

### Option A — Keep the no-emoji rule and only fix the sentences

Rewrite the journal reminders as statements and leave every title bare.

- For: one rule, nothing to police; closest to « informative, not encouraging ».
- Against: the athlete asked for emojis; on a lock screen every SharpIt notification opens with
  the same icon and name, so nothing tells a water reminder from a weekly review before reading it.

### Option B — One topic emoji as an icon, none on verdicts and setbacks (chosen)

- For: the topic is read before the words; the same convention as the app's journal and meals
  (iOS ADR 0044); a setback is not dressed up.
- Against: a fixed map to keep, and nine titles whose tests and English keys carry an emoji.

### Option C — Expressive copy: several emojis, cheers, exclamation marks

- For: the warmest reading, common in consumer fitness apps.
- Against: it is the motivational micro-copy the design language forbids, and it would sit beside
  a morning verdict that may say « Repos ».

## Consequences

### Positive

- The three journal reminders say what is true when they ring (« 💧 Pas encore d'eau notée ») and
  what to do, instead of asking.
- The wind-down reminder opens Sommeil; `eachNotificationOpensWhatItSpeaksOf` and
  `aWindDownReminderOpensSommeil` pin the routes.
- No notification copy agrees in gender any more.

### Negative

- Nine titles change for athletes who had learned the old ones; push tests and `copy-en.json` now
  hold emoji characters.
- The rule is taste until opens are measured: nothing in production records a tap by notification
  kind, so the new wording cannot yet be shown to do better than the old.

### Neutral

- Timing, quiet hours and the once-a-day claims of ADR-159 are untouched.
- Whether the mood and caffeine reminders should ring daily at all (answered 3 and 6 days out of 27) is a scheduling question left open.

## References

- `packages/server/src/lib/push/session-alerts.ts`, `athlete-notifications.ts`, `morning-push.ts`
- `packages/server/src/lib/coach/plan/plan-horizon.ts`, `handlers/coach/plan/jobs/handler.ts`,
  `lib/coach/check-ins/check-ins.ts`, `lib/locale/copy-en.json`
- iOS: `DayCheckInReminders.swift`, `SessionReminders.swift`, `WindDownReminder.swift`,
  `PostSessionCheckIn.swift`, `PushNotificationManager.swift`, `ShellRouter.swift`
