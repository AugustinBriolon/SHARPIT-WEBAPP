# ADR-169: The coach budget is counted in dollars

**Status:** Accepted
**Date:** 2026-12-02
**Author:** Augustin Briolon (with Claude Code)
**Amends:** [ADR-077](./ADR-077-extended-coach-volume-is-pro-and-counted-in-questions.md)

---

## Context

ADR-077 caps the coach at 50 000 tokens (Free) and 500 000 tokens (Pro) per rolling 24 h, and
shows the budget in questions at 8 000 tokens a question: « environ 62 par 24 h » on the Pro page,
« environ 60 » in the help centre, « sur 62 » in the iPhone gauge.

Production in November 2026 no longer matches. The coach's prompt grew with the athlete's
context, cards and playbooks, and 78 chat turns averaged 23 600 tokens (median 20 300, p90
39 700). The Pro budget bought about 21 questions, a third of what Pro advertises.

The unit is also wrong. A token counts the same whether it is fresh input, input served from the
prompt cache at a tenth of the price, or output at six times the price. 37 % of the coach's input
is served from the cache, so the gate charges the athlete for spend that did not happen, and any
gain on caching would never show in the quota.

Priced with the gateway's list prices (ADR-104), a question costs 0.0100 $ on average (median
0.0102 $, p90 0.0159 $). Since the current model setup (2026-10-25), the highest coach spend of any
athlete over a rolling 24 h was 0.215 $, the median 0.046 $.

## Decision

- The budget is in US dollars over a rolling 24 h: `FREE_DAILY_BUDGET_USD = 0.05`,
  `PRO_DAILY_BUDGET_USD = 0.25`. Each recorded coach call is priced with `aiCostUsd`, the function
  behind the admin cost page, so cached input counts at the cache price and an unknown model at
  the dearest price.
- Pro's ceiling comes from the margin: 12.99 € incl. VAT is about 10.8 € before VAT and about
  9.2 € (≈ 10 $) after Apple's 15 % commission. An athlete spending the full ceiling every day
  costs about 7.5 $ a month. Free's matches its old 50 000 tokens, enough for the onboarding's
  plan preview and a retry.
- Questions are the budget divided by `AVERAGE_COACH_QUESTION_USD = 0.01`, measured in November
  2026: about 25 a day for Pro. Free shows none, as since ADR-097.
- The gate reads the window's calls once: their sum decides the gate, and the same list gives the
  wait until enough of it ages out.
- The Pro page and the help centre quote `questionsFor(PRO_DAILY_BUDGET_USD)`, with tests that
  hold them to it. The iPhone reads `dailyQuestions` from `/api/v1/coach/quota` and needs no
  change.

## Options considered

### Option A — Dollars, ceiling from the margin, questions from the measured cost (chosen)

- **Pros:** the gate measures what SharpIt pays; caching gains show in the quota; the advertised
  number is what the gate allows.
- **Cons:** the average question cost is a constant that drifts with the prompt and the model, and
  must be re-measured.

### Option B — Keep tokens, raise the average to 24 000

- **Pros:** one constant changes.
- **Cons:** keeps charging cached input at full price; the advertised volume falls to about 20.

### Option C — Keep « environ 60 »: tokens ×3

- **Pros:** the promise holds.
- **Cons:** an athlete using the full volume would cost about 16 $ a month, more than the
  subscription nets.

## Consequences

### Positive

- No athlete would have been blocked since 2026-10-25: the highest 24 h spend, 0.215 $, is under
  the 0.25 $ ceiling. The old token gate would not have blocked anyone either (434 000 tokens at
  most).
- The question count tracks cost: a cheaper prompt or a better cache hit rate raises it.

### Negative

- The Pro page, the help centre and the iPhone gauge show « environ 25 » where they said 62 or 60.
- `AVERAGE_COACH_QUESTION_USD` and the price table in `ai-cost.ts` are kept by hand: a model or
  price change without an update misstates both the gate and the count.
- The gate prices list prices; the Flex tier and gateway surcharges are not reflected.

### Neutral

- `AiUsageEvent` already records the model and the cache-read tokens per call: no migration.
- The iOS repository's `Features/Coach/CLAUDE.md` still cites « about 62 questions Pro ».

## References

- `packages/app/src/lib/access/ai-budget-shared.ts`
- `packages/server/src/lib/access/ai-budget.ts`
- `packages/app/src/lib/admin/ai-cost.ts` ([ADR-104](./ADR-104-ai-cost-per-athlete-is-priced-from-recorded-tokens.md))
- [ADR-097](./ADR-097-free-is-the-athletes-data-coaching-is-pro-only.md)
