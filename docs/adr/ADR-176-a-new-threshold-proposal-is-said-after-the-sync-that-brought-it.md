# ADR-176: A new threshold proposal is said after the sync that brought it

**Status:** Accepted
**Date:** 2026-12-04
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-012 (threshold proposals), ADR-175 (an FTP comes down only on a near-maximal
effort), ADR-159 (notifications on the athlete's clock), ADR-096 (a push is said in the athlete's
language)

---

## Context

The athlete declined to set their FTP by hand: the application would tell them when a new value
was worth taking (2026-12-04). It would not have. The proposal was computed only when Seuils &
repères was opened, and shown only there. Nothing on the server read the records after a sync, so
an effort that moved a threshold stayed unseen until the athlete happened to open that page.

## Decision

After a sync that brought activities (the in-app sync, an imported activity, the scheduled sync),
the server computes the same preview the page shows and sends one push per new proposal:
« 📈 FTP vélo : 170 W → 185 W », opening Seuils & repères (`/settings/thresholds`). The athlete
still accepts or leaves it there: nothing is written for them (ADR-012).

- Said once per reference and direction for 30 days: an unanswered proposal is not repeated at
  every sync, and a proposal that keeps drifting by a few watts is one proposal.
- Only a faster or first value, and a lower FTP, which ADR-175 lets through only on a near-maximal
  effort. A slower pace or swim speed is read from the best efforts of a window and may be a floor:
  it stays in the page.
- A switch of its own, `notificationPrefs.thresholdProposal`, on by default; quiet hours hold it
  for the morning like every other push.

## Options considered

### Option A — Push after the sync that changed the records (chosen)

- Reuses the preview, the send path and the once-only claim the other pushes use.
- One preview per sync that brought activities: the stored records and one activity stream.

### Option B — A daily job over every athlete

- Computes for athletes nothing changed for, and says the news up to a day late.

### Option C — A badge in the app only

- Seen only by an athlete who opens the app and looks at Paramètres, which is the gap reported.

## Consequences

- An iPhone build older than this ADR opens the app on the push without reaching the page.
- A proposal the athlete declines is said again after 30 days if it still stands.
