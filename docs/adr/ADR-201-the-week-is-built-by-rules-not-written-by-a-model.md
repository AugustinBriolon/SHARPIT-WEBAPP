# ADR-201: The week is built by rules, not written by a model

**Status:** Accepted — amended by [ADR-203](./ADR-203-the-week-engine-is-fast-small-and-proved.md): the model path and its rollback flag are deleted
**Date:** 2026-12-19
**Author:** Augustin Briolon (with Claude Code)
**Related:** supersedes the generation step of [ADR-005](./ADR-005-plan-safety-gate-placement.md) (the Gate stays); [ADR-199](./ADR-199-what-the-athlete-declared-for-a-day-holds.md), [ADR-112](./ADR-112-every-endurance-plan-carries-two-strength-sessions.md), [ADR-104](./ADR-104-ai-cost-per-athlete-is-priced-from-recorded-tokens.md), [ADR-200](./ADR-200-a-morning-change-takes-proof-and-rewrites-the-work.md)

---

## Context

A generated week was one language-model call: about 12,700 tokens a week (11,900 in, 6,900 out on the
large calls), 13.4 s at p50 and 16.7 s at p95 on `POST /api/v1/coach/plan` (Vercel, 30 days to
2026-12-19, n = 13). The Gate then judged what the model wrote: 23.4 % of the 291 sessions written in
production were rejected and came back lighter or not at all. A rule the athlete declared was only advice
to the model until ADR-199 put it in the Gate; the model still lost to it session by session.

Everything the model was told is already structured: the declared days and their sports, trips, status,
the load history, the macro-plan's phase and target, the Gate's own context. The model's added value was
the words, and the words are the cheapest part to write.

---

## Decision

1. **A deterministic engine builds the week** (`lib/coach/plan/week-engine`). It reads the Gate's context
   and, in order:
   - **opens the days**: none before now, on a race, on a planned session, outside declared weekdays, in a
     window with no training or while sick; a day kept for some sports takes only those; a reduced window or
     a race eve is short and easy;
   - **doses the week**: load from the request, else the plan week's target, else four weeks of history by
     phase, within what the history tolerates (ACWR 1.3), cut by a quarter when tired; sessions from the
     declared count, else the rhythm kept over four weeks (at least three), never more than the load can carry;
   - **places** the long outing (declared long day, else the weekend), two hard sessions (one when light,
     easy, or with a race; three when « max » and six sessions) as far apart as the days allow, and strength
     off the hard days and their eves;
   - **picks sports** from the history: hard sessions in the sport the athlete completes most, the rest in
     proportion to what they complete;
   - **writes each session** from a library parameterised by sport, intensity and length: repeats sized to
     the main part, strength in the five blocks of the strength template, the load read from the steps.
2. **The Gate runs while the week is built**, not after it: a rejected session becomes its lighter version
   (or mobility, for strength) and the week is judged again, up to eight passes; a session the Gate still
   rejects leaves. A week over the tolerated load is shortened a tenth at a time. What comes out carries no
   rejection.
3. **No model is called.** Titles, reasons and the summary are written from what the engine decided, in the
   athlete's language. The prompt is not built.
4. **The output keeps the generation shape**, so `finalizePlan` — normalisation, the Gate, the recorded
   decisions, key sessions, steps and descriptions — is unchanged, and so is what the app receives.
5. **Strength**: one session from four sessions a week, two from six (one in a light week). Strength is the
   session athletes complete least (85 % against 94–97 % for endurance in the replayed history); the Gate
   still warns when the week holds fewer than ADR-112's two.
6. **Rollback** for one release: `SHARPIT_PLAN_GENERATOR=model` brings the model back. Access is unchanged:
   generating a week stays Pro, with the free week every 30 days.

---

## Evidence

Replay bench (`apps/api/scripts/bench`), corpus exported by `plan-corpus.sql`, anonymised: 43 weeks the
model wrote in production, 101 weeks the athletes trained, 24 fixtures (trips, injury, illness, taper,
declared week, fatigue). Each week is rebuilt with the Gate context of its day (last reading of the ten
days before, else a neutral one); the model's recorded weeks are judged by today's Gate on the same context.

| Criterion (43 weeks the model wrote)        | Model                      | Engine                      |
| ------------------------------------------- | -------------------------- | --------------------------- |
| Tokens per week                             | 12,741                     | 0                           |
| Cost per week                               | $0.0244                    | $0                          |
| Latency p50 / p95                           | 13.4 / 16.7 s (prod route) | 3.4 / 5.5 ms (build + Gate) |
| Sessions rejected (today's Gate, replayed)  | 2.7 %                      | 0 %                         |
| Sessions rejected (recorded in production)  | 23.4 %                     | —                           |
| Gap between target and generated load       | 142.5 %                    | 23.6 %                      |
| Weeks with 2–3 key sessions                 | 67.4 %                     | 81.4 %                      |
| Weeks with key sessions well placed         | 79.1 %                     | 100 %                       |
| Sessions within days, trips and constraints | 93.8 %                     | 100 %                       |
| Historical adherence to the session's type  | 85.1 %                     | 85.5 %                      |

End to end through the server path on the local database (`bench:plan:time`, 30 weeks): p50 116 ms,
p95 174 ms, 1.0 s for the first, cold call.

---

## Options considered

- **Trim the prompt, cache it, take a cheaper model.** Perhaps ×2 on cost and time; the Gate still rejects
  what the model writes. Rejected.
- **Engine with a one-line reason from a small model.** Tokens down ×20, latency still in seconds, and the
  reason adds nothing the rule does not already say. Kept possible, not built.
- **Engine only (chosen).** No tokens, milliseconds, and the Gate's rules hold by construction.

---

## Consequences

- A week no longer costs the athlete's coach budget; the budget check before a request is unchanged.
- The week reads less varied in its words: the same rule writes the same sentence.
- Free wording in the request (« plus de vélo ») is honoured only where it becomes a day rule
  (`askedRestrictions`); the rest is no longer read. The model path keeps it while it exists.
- Adherence is barely ahead (+0.4 pt) and rests on 13 weeks of completion history for one athlete:
  read it again on a month of engine weeks.
- The corpus holds 144 real weeks, not 200: production has nine profiles and one regular athlete.
- `SHARPIT_PLAN_GENERATOR=model` and the model path are deleted after one release without a rollback.
