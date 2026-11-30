# ADR-153: The post-session question rides on the session-done push

**Status:** Accepted
**Date:** 2026-11-30
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-068 (zone lifecycle), ADR-100 (worsening conduct), ADR-096 (FR/EN), positioning
2026-10-02 (E1 « Séance dans la boîte », F1 « Rattraper ma semaine »), `research/competitive-gap-roadmap.md` item 1

---

## Context

The after-session reassessment already exists: `reassessment-due.ts` (« after_session ») owes a
reading to every open pain or injury once a session has loaded it, and the iOS activity screen shows
« Zones à réévaluer ». Three things limited it:

1. **Reach.** The question waited until the athlete opened the activity. The E1 push, sent within
   the hour after sync, said « Séance dans la boîte · 92 % du plan » and asked nothing.
2. **Breadth.** With no open pain there was no question at all. The session feeling existed
   (`Activity.feeling`) but nothing asked for it.
3. **Reaction.** A worse reading weighed only at the next plan check (`plan-gate/rules/sensitive-zone.ts`).
   Nothing opened « Ajuster le planning » while the athlete could still act on it.

Competitors close this loop: RestOrTrain sends a post-ride question with suggested replies
(`NotePrompt`), and Zing rates each set and lightens tired muscles. SharpIt's outcome is ≥ 70 %
of planned sessions done in weeks 1–4, and a plan that reacts to the athlete within the hour is
the self-repairing plan made visible.

---

## Decision

One deterministic rule, in `@sharpit/app/lib/post-session/post-session-check-in.ts`, owns the
question, the answers and the reaction. The model decides none of them.

- **Which question.** First, an open PAIN or INJURY owed an after-session reading (the
  `reassessmentDue` rule, worst first): « Et « Genou droit » après ta course seuil ? ». Else the
  session feeling, unless it is already given: « Comment tu as senti ta course seuil ? ». Else no
  question.
- **Where.** On the E1 push: the question is the alert `subtitle`, and the push carries
  `checkIn { kind, activityId, noteId?, question }` and the category `SESSION_CHECK_IN_PAIN` or
  `SESSION_CHECK_IN_FEELING`. Without a question the push is unchanged (`SESSION_DONE`).
- **Four buttons**, because a notification cannot hold a 0–10 slider:
  - pain: `none` 0, `light` 2, `clear` 5 (= `PROTECT_SEVERITY`), `pain` 8, on the scale the
    zone's own check-in uses;
  - feeling: `good` Bien, `okay` Correct, `hard` Mal, `very_hard` Très mal (« Très bien » folds
    into « Bien »; the activity screen keeps the full scale).
- **Stored where the app stores it.** A pain answer is a zone check-in through
  `recordPhysicalCheckin` (now shared with `POST /physical-notes/[id]/checkins`). A feeling answer
  is `Activity.feeling`, followed by the same observation and wellness refresh as the activity
  PATCH.
- **Contract.** `GET /api/v1/post-session-check-in?activityId=` and `POST` (`{ activityId, kind,
noteId?, answer }`) both return `{ apiVersion: 1, checkIn, adaptFocus }`. The status is computed
  from stored state, so an answer given on the activity screen reacts the same way as one given
  from the notification.
- **Reaction.** `adaptFocus` is non-null, and « Ajuster le planning » opens with it, when:
  - a zone reads ≥ 5/10, or the session felt « Très mal » (always);
  - a zone got worse than its last reading before the session, or the session felt « Mal », **and**
    a key session or one above endurance (tempo, threshold, VO2max, race) is still due within two
    training days.
    The focus is written in the athlete's voice (« Après ma course seuil, « Genou droit » est à
    5/10. Allège la suite de ma semaine… »), in French or English.

---

## Options considered

### Option A — Deterministic rule on the existing push (chosen)

- **Pros:** the same loop as `reassessment-due.ts`, testable and predictable; no new push and no
  model cost; readings land in the history the plan gate and the coach already read; old app
  versions only see a subtitle.
- **Cons:** four buttons are coarser than the 0–10 check-in; « Très bien » cannot be given from
  the notification.

### Option B — Let the coach model write the question

- **Pros:** richer wording that can cite the session's data.
- **Cons:** the model would again decide whether a question is asked, which is the failure
  `reassessment-due.ts` was written to remove; it costs a call per synced session; and the
  answers could not be mapped to stored values.

### Option C — Second server push when an answer calls for adapting

- **Pros:** works without app code in the background handler.
- **Cons:** two server pushes for one session. The POST response already carries `adaptFocus`, so
  the app can post a local notification that opens the adapter.

### Option D — Keep the question on the activity screen only (status quo)

- **Pros:** no work.
- **Cons:** misses the hour after sync, the moment the athlete can still change tomorrow.

---

## Consequences

### Positive

- Every synced session of today or yesterday gets at most one question within the hour, with no
  model call.
- An answer at the protect threshold or a « Très mal » opens « Ajuster le planning » with the
  reason already said.
- One check-in path (`recordPhysicalCheckin`) for the zone page and the notification.

### Negative

- The iOS app must register both categories and answer in the background with its stored token;
  until it ships, the question is only read in the subtitle.
- Apple Health activities store wall-clock time as UTC, so the « since the session started »
  window can be off by the athlete's UTC offset (an hour in Paris). A reading given in that hour
  may be asked for again. Accepted.
- « Très bien » is not reachable from the notification.

### Neutral

- `ApnsPayload.aps.alert` gains an optional `subtitle`.
- The route is a v1-only surface, listed in `NATIVE_V1_ONLY`.
