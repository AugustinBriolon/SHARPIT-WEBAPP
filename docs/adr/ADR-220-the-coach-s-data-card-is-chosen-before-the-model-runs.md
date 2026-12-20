# ADR-220: The coach's data card is chosen before the model runs, and costs no token

**Status:** Accepted
**Date:** 2026-12-20
**Author:** Augustin Briolon (with Claude Code)
**Related:** builds on ADR-119 (data cards carry the figures a read tool measured), ADR-219 (a meal's card is laid before the coach writes); keeps ADR-111 (one card per answer)

---

## Context

A data card appeared in the coach only when the model chose to call one of three read tools
(`explainDayScores`, `explainTargetBand`, `compareSleepVsReadiness`). Production, 111 turns from
2026-10-30 to 2026-12-20, shows what that costs and how often it happens:

- **The card is rare.** 24 turns of 111 drew one. Questions on food, on the week ahead or on the
  training load never did: no card existed for them.
- **The card costs a second model pass.** 14 of the 24 card turns took two steps or more: the
  model calls the tool, then is called again with the result. Those turns read 31 120 input tokens
  against 18 882 for a one-step turn, and the first word came after 4.4 s against 2.9 s.
- **Nothing measured whether the card was the right one.** The choice lived in the prompt.

OpenAI's « How we built Intelligent UI in ChatGPT » (2026-12-18) describes the opposite end: the
model composes the interface, token by token, from low-level components whose defaults carry the
style. What transfers to a coach that runs on a small model is its economics — fewer generated
tokens, components that look right with nothing set, something on screen before the answer ends —
not the model-written layout.

## Decision

1. **The card is chosen by a classifier on the server, before the model is called.** A seven-way
   linear classifier (six cards and « none ») reads the question's hashed words, word pairs and
   pieces of words (`coach-widget-features.ts`, `coach-widget-model.ts`). It was trained offline
   on 4 116 athlete messages a large model wrote and labelled once
   (`apps/api/scripts/train-coach-widget-model.ts`); at run time it calls nothing. A card is laid
   only when the classifier is at least 90 % sure — the lowest confidence that keeps 98 % of the
   cards right on the tuning set. Below that the turn is what it was: the model may still call a
   card tool.
2. **The server lays the card first.** The route reads the card's figures beside the guard and the
   prompt (`layCoachCard`), and opens the stream with a `data-card` part
   `{ schemaVersion, card, markdown }` before the model's first token. A card with nothing on it
   (no score, fewer than two nights, nothing eaten and no goal, no session in seven days) is not
   laid. A read that fails lays nothing and never fails the answer.
3. **The model comments the card, it does not fetch it.** The card's figures ride under the
   athlete's question as a note, in the conversation and not in the system prompt, and the tool
   list is not narrowed: the prompt's prefix is the same with or without a card, so the provider's
   cache keeps serving it. A card tool the model calls anyway is hidden from the stream
   (`isInactiveToolChunk`), so one answer never shows two cards. On later turns the card reaches
   the model as text (`laidCardAsText`), as a meal card does.
4. **Three cards are added**, each read by an existing loader: `nutritionDay` (the food log
   against the day's goals), `trainingLoad` (fitness, fatigue, freshness and six weeks of
   freshness), `weekAhead` (the sessions of the next seven days). The three existing kinds are laid
   the same way. One reader per card (`coach-widget-cards.ts`) serves both the tool and the laid
   card, so a card shows the same figures whoever asked for it.
5. **A client says it draws laid cards.** The request carries `widgets: 1`. Without it nothing
   changes: an installed app that does not know the part keeps the cards the model calls for. The
   web chat draws no data card and sends nothing.

## Consequences

- **Measured on 1 029 messages labelled twice, blind** (one model wrote each message with its
  label, a second labelled the bare messages; the two agreed on 1 029 of 1 039). On the 337 never
  used for tuning: 97.6 % of the cards shown are right, 76.5 % of the questions that call for a
  card get theirs, 0.5 % of the messages that call for none get one. Keyword rules written first
  scored 84.2 % and 39.2 % on the same set and were dropped. `coach-widget-question.eval.test.ts`
  fails under 97 % / 70 % / 2 %.
- **Cost of the choice:** 0 token, 13.5 µs per question, a 306 kB weights file. A card turn is one
  model pass instead of two; from the traces above that is about 12 000 input tokens and 1.5 s to
  the first word saved on such a turn. Not yet measured in production.
- **The corpus is synthetic.** Both labellers are models of the same family and the 25 real
  questions the owner asked hold too few card questions to measure anything. Real turns are logged
  with the card laid (`[coach-chat] scope … card`), to be read again.
- **Retraining is a script.** New labelled questions go into `coach-widget-training.json`, the
  script rewrites the weights and the threshold, the held-out test says whether it still holds. A
  question in the evaluation set is never trained on.
- **A card adds reads to its turn** (day scores, the plan, the food log, the load curve), in
  parallel with reads the turn already makes.

## Alternatives considered

- **Keyword rules.** Written first: 84 % of cards right, 39 % found. Athletes ask indirectly
  (« mes batteries sont à combien ? », « j'ai koi demain »).
- **A small model call to route.** Tokens and latency on every turn, for a choice among seven.
- **Let the model compose the card.** Needs a model trained for it and a client runtime; the
  figures would be model-written, which ADR-119 forbids.
- **Narrow the tools on a card turn.** Changes the cached prefix and costs more than it saves.
