# ADR-168: The background briefing is kept until its phase, readiness or sessions change

**Status:** Accepted
**Date:** 2026-12-02
**Author:** Augustin Briolon (with Claude Code)
**Amends:** [ADR-092](./ADR-092-background-briefing-has-its-own-ledger-and-a-debounce.md)

---

## Context

A cost audit read the production `AiUsageEvent` ledger for November 2026. One athlete had 484
`briefing` model calls for 30 stored briefings: 12 to 31 a day, each about 6 200 input and 1 500
output tokens. Priced on the Flex tier that is about 1.84 USD of the 3.94 USD the athlete's AI
cost that month, the largest share of any feature. `DailyBriefing` keeps one row per day, so 15
generations out of 16 were overwritten.

Two things ask for a rewrite far more often than the day changes:

- `onProviderSyncCompletedInPlace` schedules the background tasks with `regenerateBriefing: true`
  on every provider sync, whether or not the sync brought anything.
- `refreshAthleteStateInPlace` asks for one whenever the `recommendations` freshness is not
  `fresh`, which `isRecommendationsStale` reports as soon as an inference ran after the briefing
  (`briefingAt < reasoningAt`), and when the stored phase (resolved from the athlete's day)
  differs from the phase read from the clock.

Only the 15-minute debounce of ADR-092 stood between those signals and the model, and it does
not hold when syncs start together: calls finishing within the same seconds (07:14:10, 07:14:10,
07:14:13 on 2026-11-02) each read the briefing before any of them wrote it, and each paid the
model.

## Decision

The background path keeps the stored briefing while it still says what the day says.

- `generateAndStoreDailyBriefing` takes `keepWhileItStands`, which `runBackgroundTasks` passes.
- With it, the stored row is returned untouched when `briefingStillStands`: the phase resolved now
  equals `phaseAtGeneration`, today's readiness equals the stored `readiness`, and no `Activity`
  dated today or yesterday was created, and no `PlannedSession` of today updated, since
  `generatedAt`.
- The briefing's inputs (phase, coach context, day context) are read once by `loadBriefingInputs`
  and reused by the generation when the briefing is rewritten.
- When a rewrite is due, the call first claims it (`claimBriefingRewrite`): it moves the row's
  `generatedAt` only if no other call moved it first (`updateMany` on `id` and the `generatedAt`
  it read), or, with no row yet, creates the row with the deterministic text and no phase
  (`createMany` with `skipDuplicates`). A call that loses the claim returns the stored row without
  calling the model. If the model call throws, the claim gives `generatedAt` back; a first-of-day
  row stays with no phase, so the next call rewrites it.
- The 15-minute debounce stays in front of it. The explicit `POST /api/coach/briefing` route still
  regenerates on demand and takes no claim, so a tap never returns an old briefing.
- No migration: the rule reads columns that already exist.

## Options considered

### Option A — Keep the briefing while phase, readiness and sessions are unchanged (chosen)

- **Pros:** no schema change, so nothing to order against a deploy; the rule is three facts an
  athlete would name as "something changed"; a pure function, tested alone.
- **Cons:** approximate. A change that moves none of the three no longer rewrites the briefing.

### Option B — Store a hash of the prompt and rewrite when it differs

- **Pros:** exact: the same prompt is never sent twice, any change in the context is seen.
- **Cons:** a new `DailyBriefing` column, whose migration must reach production before the code
  that writes it; the context carries values that move without meaning (rounded loads, relative
  times), so the hash would differ more often than the briefing needs.

### Option B2 — Serialise rewrites with a Postgres advisory lock

- **Pros:** a textbook lock; no placeholder row.
- **Cons:** the lock lives as long as its transaction, which would stay open through a model call
  of 10 to 20 seconds on a pooled serverless connection.

### Option C — Raise the debounce to a few hours

- **Pros:** one constant.
- **Cons:** a session done ten minutes after a briefing waits hours for its debrief, and a day
  where nothing happens is still rewritten every few hours.

## Consequences

### Positive

- At most one model call per phase, readiness change or session. Replayed on November 2026 (the
  real calls, activity and plan timestamps; one readiness change a day assumed, since only the last
  `DailyHealth` update is stored): about 80 calls instead of 484, 0.29 USD instead of 1.84 USD on
  the Flex tier. Without the claim the same replay keeps 141 calls, 61 of them racing syncs.
- The check is one row read and two counts on top of the context the generation already built.

### Negative

- Sleep or HRV detail that arrives without moving the readiness, a pain note in the journal, or an
  edit to the athlete's personal context does not rewrite the briefing until the phase changes or
  a session lands.
- A stored deterministic fallback (failed validation, or written before the athlete became Pro) is
  kept by the same rule.
- On the first rewrite of a day, the deterministic text is visible for the seconds the model
  takes.
- `Activity.createdAt` is the signal for a session: an activity edited after the briefing (a
  renamed ride, a merged duplicate) does not count.

### Neutral

- The freshness service still reports the briefing as stale in the cases above; that signal now
  only asks the question, and `briefingStillStands` answers it.
- The prediction is checked by counting `AiUsageEvent` rows with `feature = 'briefing'` per day
  after the deploy, and on the AI Gateway's spend for the model.

## References

- `packages/server/src/lib/briefing/daily-briefing.ts` (`briefingStillStands`,
  `generateAndStoreDailyBriefing`)
- `packages/server/src/lib/athlete-state/background.ts` (`runBackgroundTasks`)
- [ADR-104](./ADR-104-ai-cost-per-athlete-is-priced-from-recorded-tokens.md)
