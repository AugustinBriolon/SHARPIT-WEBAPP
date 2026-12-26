# ADR-236: A described meal is told as it is read

**Status:** Accepted
**Date:** 2026-12-26
**Author:** Augustin Briolon (with Claude Code)
**Related:** amends [ADR-141](./ADR-141-a-described-meal-is-read-dish-by-dish.md) (limits, one JSON answer) and [ADR-179](./ADR-179-a-chains-food-is-read-on-the-chains-own-page-for-its-country.md) (a menu search holds the answer); [ADR-215](./ADR-215-a-photo-joined-to-a-coach-question-is-read-and-never-stored.md)

---

## Context

On 2026-12-26 the owner described a meal and thought the app had frozen. The production log of that
request shows 23.5 s in the model, then two web searches for a chain's menu, and nothing sent to the
phone before the end.

Run against the live gateway, the cause was not the model's speed:

- **Gemini refused every request.** The answer's schema bounded each field and each list
  (`min`, `max`, eight dishes of eight foods). Gemini compiles the schema and answers « The specified
  schema produces a constraint that has too many states for serving ». The gateway then fell back to
  another model. Measured: about 10 s to be refused, on 48 requests of 48. Nothing said so: the log
  named the model asked for, not the one that answered.
- **A chain's menu held the whole meal**, up to 20 s, for one food of it.
- **Open Food Facts could hold it too**: 12 s, tried twice.

The food's emoji was picked on the iPhone from its name alone: a word table, then Apple's on-device
model over a closed list, right for 14 names of 20.

## Decision

1. **The schema sent to the model states no limit.** The limits are applied to the answer
   (`readDishes`): eight dishes, eight foods, lengths, ranges, coherent figures. A test fails if a
   limit comes back into the schema.
2. **Words are read by `MEAL_WORDS_MODEL`** (Gemini 3.1 Flash Lite, `minimal`). A photo keeps the
   structured model at `low`: no photo was measured.
3. **Asked for `text/event-stream`, the route tells the meal as it is read**, in the progress protocol
   of the plan: `partial` (name, emoji, grams of each food already whole), then `result`. Asked for
   JSON it answers as before, for the app builds already installed.
4. **A chain's menu no longer holds the meal.** The `result` is told with the estimate, the menu is
   searched, and a second `result` corrects it. A menu already stored is in the first one.
5. **Open Food Facts has 2 s**, then the estimate is kept.
6. **The model that reads the meal gives each food its emoji.** It knows the dish, not only a name.
   Anything but one emoji is dropped. The iPhone keeps its table and Apple's model for foods that
   were not described.
7. **The app may read the meal while it is written.** Such a request says `ahead: true`: it has its own
   rate limits (6 per 20 s, 60 per hour), so it never refuses the one the athlete asks for, and it
   searches no chain's menu once the app has dropped it.
8. **The log names the model that answered** (`servedModel`), so a silent fallback shows.

## Options considered

### The model for words (twelve golden meals, three reads each)

| Model                     | Thinking | As expected | First food | Whole meal |
| ------------------------- | -------- | ----------- | ---------- | ---------- |
| **Gemini 3.1 Flash Lite** | minimal  | 36/36       | 2.3 s      | 2.9 s      |
| Gemini 3.1 Flash Lite     | low      | 34/36       | 2.6 s      | 3.1 s      |
| Gemini 3 Flash            | minimal  | 35/36       | 3.1 s      | 3.9 s      |
| Gemini 3 Flash            | low      | 34/36       | 3.7 s      | 4.6 s      |

Medians, 144 reads sent within a few seconds of each other. Claude Haiku 4.5 read 12 of 12 in 11 s.

### The emoji on Apple's on-device model

Kept on the iPhone, at no cost and without a server. Tried on 60 French names, with worked examples
and an English description first: 39 right with the shipped list, 32 with a longer one. The server
model, asked for any emoji, got 70 of 90, most of its misses being near ones (a curry for a couscous).

### Faster hardware instead of reading ahead

GPT-OSS 120B on Groq, on the golden meals read twice: 19 of 24 as expected in 1.0 s, against 24 of 24
in 1.4 s for the model kept. Cerebras answered none, being at capacity.

## Consequences

### Positive

- The first food shows after about 2 s and the meal is whole in about 3 s, where it took over 23 s.
- The coach's meal photo uses the same schema, so it no longer waits for the refusal either.

### Negative

- The figures of a chain's food can change under the athlete's eyes when its menu arrives. The app
  leaves alone a food the athlete has already touched.
- A meal's words leave the phone while they are written, not only at the tap, and a read the athlete
  writes past is paid for nothing (under $0.001 each).
- A refusal known only once the stream is open cannot be an HTTP status: it is the `status` of the
  stream's `error` event.

### Neutral

- Photo reading was not measured again.

---

## References

- `packages/server/src/lib/nutrition/food-log/food-describe-schema.ts`, `food-describe.ts`,
  `described-meal.ts`
- `packages/server/src/handlers/food-log/describe/handler.ts`
- `apps/api/scripts/eval-food-describe.ts` (now timed)
