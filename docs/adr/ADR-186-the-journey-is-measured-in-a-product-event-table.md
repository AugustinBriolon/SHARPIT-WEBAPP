# ADR-186: The journey is measured in a product event table

**Status:** Accepted
**Date:** 2026-12-05
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-153 (the outcome: ≥ 70 % of the plan over the first four weeks), ADR-125 (GDPR
storage), ADR-167 (data portability)

---

## Context

The roadmap of 2026-12-05 recruits 20 to 30 triathletes in January. The weekly beta report already
measures the outcome (plan adherence over the first four weeks) from `PlannedSession`, but nothing
says where a new athlete stops before that: onboarding, first sync, first plan, the paywall. Nor
whether they come back. Production has no product event table (a decision of 2026-10-02, when one
athlete used the app), so those steps cannot be counted.

## Decision

1. **One table, `ProductEvent`**: athlete, name, a few flat `props`, date. Deleted with the
   athlete, included in the GDPR export.
2. **Only what the data tables do not keep.** Recorded by the server where it happens:
   `signed_up`, `onboarding_completed`, `plan_week_added`, `subscription_started` (first row of an
   Apple subscription). Reported by the app through `POST /api/v1/product-events`, limited to the
   names the phone alone sees: `app_opened` (one row per athlete and UTC day) and
   `paywall_viewed`. The first synced activity and the sessions done are read from `Activity` and
   `PlannedSession`, not duplicated.
3. **A measurement never breaks what it measures**: a failed write only logs.
4. **No third-party analytics SDK.** The events stay in our database, next to the data they
   explain; no new processor to declare.
5. **Monday's beta report gains a funnel**: athletes signed up in the last 56 days, the share at
   each step, and returns in the week from day 7 and from day 30, counted only among those signed
   up long enough ago.

## Options considered

- **A third-party SDK (PostHog, TelemetryDeck).** Dashboards for free, but a new processor in the
  privacy policy and App Privacy, and SDK weight in the app, for a cohort of 30. Rejected for now.
- **Derive everything from existing tables.** Works for syncs and sessions; there is no trace of
  a paywall seen or of a day the app was opened. Rejected.
- **A first-party table (chosen).** Smallest change, our own data, SQL-readable.

## Consequences

- App Store Connect's App Privacy must declare « Usage Data › Product Interaction », linked to the
  user, used for analytics, not for tracking.
- Funnel steps before this ADR read as empty for older athletes (`app_opened`, `paywall_viewed`);
  sign-up and onboarding fall back on `AthleteProfile` dates.
- The client list is closed: a new client event is a code change on both sides.

## Addendum — 2026-12-08: the on-device note suggestion

The client list gains `note_suggestion_shown` and `note_suggestion_accepted` (iOS ADR 0054): the
iPhone's on-device model offers to file a free coach note as an injury, a trip or a constraint. The
events are counts only — neither the note nor the kind read in it leaves the phone. Accepted over
shown under 80 % retires the feature:

```sql
SELECT name, count(*) FROM "ProductEvent"
WHERE name LIKE 'note_suggestion_%' GROUP BY name;
```
