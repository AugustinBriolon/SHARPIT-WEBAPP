# AI tiers inventory — 2026-12-14

Step 1 of the three-tier plan (server model / on-device model / no model). For every output a
model writes today: what writes it, how often, who may get it, what the athlete sees without it,
and whether the iPhone's model is worth measuring for it. Nothing here is decided; step 2 measures.

Sources: the code at `0e98b202..4a56ad36`, prod `AiUsageEvent` for athlete `default` over the last
30 days (2026-11-14 → 2026-12-14), the on-device evidence of `SHARPIT-APP/docs/audits/2026-12-08-apple-intelligence.md`.

## The ten call sites

| #   | Output                                      | Code                                                                       | Calls / 30 d (avg tokens in → out)     | Gate today                                                       | Without a model the athlete sees                                                                        | Floor                                                                                                                     |
| --- | ------------------------------------------- | -------------------------------------------------------------------------- | -------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 1   | Morning briefing                            | `lib/briefing/daily-briefing.ts`                                           | 372 (6.4k → 1.6k)                      | Pro + AI consent                                                 | the deterministic briefing (same fields)                                                                | **exists**                                                                                                                |
| 2   | Session compliance (« note de conformité ») | `lib/coach/plan/coach-analysis.ts` `analyzePlannedSession`, `analyzeBrick` | part of 166 `analysis` (3.5k → 1.7k)   | route `planned-sessions/[id]/analyze` is **Pro before anything** | Free: nothing at all. A Strava-only session gets `computeSessionCompliance` (ADR-173), but only for Pro | **partial**: the computed reading exists, same `SessionAnalysis` shape, but is limited to Strava-only and sits behind Pro |
| 3   | Activity narrative                          | `lib/activity/narrative/activity-narrative.ts`                             | part of 166 `analysis`                 | `canGenerateNarrativeForActivity`                                | no narrative                                                                                            | **none**                                                                                                                  |
| 4   | Meal from a description / photo             | `lib/nutrition/food-log/food-describe.ts`                                  | was in `analysis`, now `meal`          | Pro + AI consent (403 otherwise)                                 | search, barcode, manual entry                                                                           | **exists** (by hand)                                                                                                      |
| 5   | Chain menu item facts                       | `lib/nutrition/food-log/menu-item-facts.ts`                                | was in `analysis`, now `meal`          | inside #4                                                        | the estimate from #4                                                                                    | n/a (web search: server only)                                                                                             |
| 6   | Nutrition day reading                       | `lib/nutrition/analysis/nutrition-analysis.ts`                             | was in `analysis`, now `nutrition`     | AI consent                                                       | totals against goals                                                                                    | **exists** (figures, no words)                                                                                            |
| 7   | Weekly review                               | `lib/coach/weekly-review.ts`                                               | in 95 `coach`                          | Pro                                                              | teaser instead of the page                                                                              | **none**: the week's figures are computed but not shown without the text                                                  |
| 8   | Coach check-ins                             | `lib/coach/check-ins/check-ins.ts`                                         | in 95 `coach`                          | Pro + budget                                                     | nothing (the feature is the coach)                                                                      | n/a                                                                                                                       |
| 9   | Coach chat                                  | `handlers/coach/chat/handler.ts`                                           | 95 (20k → 0.7k)                        | Pro + budget                                                     | teaser                                                                                                  | n/a                                                                                                                       |
| 10  | Week generation, adapt, plan horizon        | `lib/coach/stream-structured-generation.ts`, plan handlers                 | 3 `autoplan` + chat share (12k → 1.8k) | Pro (one free week / 30 d, ADR-193)                              | manual session creation                                                                                 | **exists** (by hand)                                                                                                      |

Fixed with this inventory: meals (#4, #5) and the nutrition reading (#6) were recorded as
`analysis`, mixed with session compliance; they now record `meal` and `nutrition`, so each output
can be priced and, later, compared tier against tier. Only `coach` counts against the budget
(`ai-budget.ts`); `ai-cost.ts` reads `coach` only — no reader depended on `analysis`.

## Consent gap found and closed (2026-12-14)

The AI consent (`aiProcessingConsentAt`) was checked by the coach routes (chat, plan, adapt,
weekly review, briefing), the meal description and the narrative route, but not on three paths that
send a session's data to the model: the session compliance (#2, from the analyse route and after an
automatic link), the brick analysis, and the narrative run after a manual activity's save (#3). A
Pro athlete who had withdrawn the AI consent still had these written. Now the check sits in the
functions themselves (`analyzePlannedSession` falls back to the computed reading, `analyzeBrick`
and `runActivityNarrativeAnalysis` write nothing), so every caller gets it. Checked in prod (`AiUsageEvent` `analysis` joined to `aiProcessingConsentAt`): 327 calls predate
the consent or had none — 310 on the founder's account before its consent was recorded
(2026-11-10), 17 on the demo account (seeded, last 2026-09-26). None since 2026-11-10, no real
athlete other than the founder.

## Where the on-device model is worth measuring

The on-device model is a small one: good at sorting and extracting short text (9/10 on note types),
bad at quantities (0/6 meals) and adds nothing when it only restates figures (night sentences,
10/10 faithful, 0 value). Its context window must be read on the device (`contextSize`, iOS 27);
inputs above it cannot go there as they are.

| #       | Measure?        | Why                                                                                                                                                             |
| ------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2       | **Yes, first**  | The figures are computed (ADR-173 readings); the model would only word a verdict already decided. Input 3.5k tokens today, can shrink to the computed readings. |
| 3       | Yes, with #2    | Same job: word computed facts.                                                                                                                                  |
| 6       | Yes             | Words totals against goals; the figures are already there.                                                                                                      |
| 4       | **Re-run only** | Rejected 2026-12-08 (0/6). Re-run `meal.swift` on the iOS 27 model and on real prod descriptions before any change; keep the server otherwise.                  |
| 1       | Only after #2   | The deterministic briefing already covers it; the night eval showed restating. Input 6.4k is likely above the device's window.                                  |
| 5, 7–10 | No              | Web search (#5); long context and judgment (#7–#10). Private Cloud Compute is the only other tier for them, pending Apple's entitlement answer.                 |

## Floors to build before any tier switch

1. **Compliance for every session, Free included**: run `computeSessionCompliance` (duration reading
   at least) for any linked session when no model may run — Free, no AI consent, or the athlete's
   choice — instead of answering 402 before anything. Today the Free athlete's « note de conformité »
   is empty.
2. **Weekly review figures without the text**: show the computed week (sessions, volume, load, time
   by sport) to everyone; only « Faits marquants » and « La semaine qui vient » need a model.

## Step 2 inputs (prod, athlete `default`, anonymised before leaving Neon)

- Every `SESSION_COMPLIANCE` analysis of the last 60 days with its facts (#2), and the narratives (#3).
- Every described meal with its stored result (#4).
- The nutrition day readings with their facts (#6).

## Not checked

- The on-device `contextSize` (needs an iPhone 15 Pro or later; the simulator refuses the model).
- Whether a Free athlete's iPhone shows anything for #2: read from the code, not seen on screen.
