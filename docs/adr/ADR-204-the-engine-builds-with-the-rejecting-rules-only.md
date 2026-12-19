# ADR-204: The engine builds with the rejecting rules only, and is measured cold

**Status:** Accepted
**Date:** 2026-12-19
**Author:** Augustin Briolon (with Claude Code)
**Related:** corrects the figures of [ADR-203](./ADR-203-the-week-engine-is-fast-small-and-proved.md)

---

## Context

ADR-203 left the engine at ×19 p50 against the ×100 asked. Measuring again showed that figure was
flattered. The benchmark rebuilt the same week 200 times, so every cache keyed by an instant hit after
the first round. In production each generation reads a history the process has not seen.

---

## Decision

1. **Measure cold.** `bench:plan:speed --fresh` deep-copies the input every round and moves each history
   instant a few milliseconds, so no cache carries over between rounds. With that, ADR-203's engine was
   p50 103 µs and p95 283 µs: ×14 and ×17 against the start (1,404 and 4,718 µs), not ×19 and ×28.
2. **Build with the rejecting rules.** While it builds, the engine reads three things: whether a session
   is rejected, its safer alternative, and whether the week passes its load. `evaluateForConstruction`
   runs the 8 rules that can reject, plus the weekly load. That is the same decision as the 22 rules,
   because no other rule can reject or offer an alternative. `invariant-proofs.test.ts` checks this
   statically on every rule file. The final check of a week is still the full `evaluatePlan`.
3. **The Paris training day without `Intl`.** The default training day is the Europe/Paris date, and
   Paris has kept the EU summer-time rule since 1996. `parisTrainingDayId` computes it, and the zone
   database answers outside 1996–2099. It is proved against `computeTrainingDayId` on every hour from
   1996 to 2099, about 913,000 hours: a Paris day boundary always falls on a UTC hour.
4. **Week and day keys by local day number**, with no `Date` built. They are proved for every day from
   1970 to 2100, on UTC, Paris, Los Angeles and Kolkata.
5. **Read once per week:** the Gate context, the sensitive zones (per conditions list and instant), and
   the load-window history by instant. The engine also uses native date steps.

---

## Evidence

| Measure (`TZ=UTC`, median of 3) | Start    | ADR-203 (cold) | ADR-204 (cold)   |
| ------------------------------- | -------- | -------------- | ---------------- |
| Engine p50 per week             | 1,404 µs | 103 µs (×14)   | **56 µs (×25)**  |
| Engine p95 per week             | 4,718 µs | 283 µs (×17)   | **122 µs (×39)** |

Command: `yarn api bench:plan:speed --corpus corpus.json --rounds 200 --fresh`.

Output: `bench:plan:oracle` on UTC is byte-identical to c6850ac4 for all 168 replay weeks and every Gate
verdict. All tests pass, including the 23 properties and 10 proofs.

**What blocks ×100 (14 µs):**

- Nothing dominates any more. No function takes more than 5 % of self time, and the anonymous closures
  of the engine take 15 %.
- What remains is the week's own construction: days, dose, placement, sizing, steps, copy. The load
  reading (12 %) is shared with the rest of the app.
- A further ×4 would mean writing the engine without allocation (typed arrays per day, no closures). That
  is a different program, judged against the Gate's own reading of the athlete.

**Relevance:** unchanged by design. The output is identical, which was this round's invariant. ADR-203's
replay figures stand: 0 rejections, constraints 100 %, adherence 85.2 %.
