# ADR-219: A meal photo in the coach is read as a meal first, and lands as one card

**Status:** Accepted
**Date:** 2026-12-20
**Author:** Augustin Briolon (with Claude Code)
**Related:** amends ADR-215 (a photo joined to a coach question); builds on ADR-216 (the Pro photo read), ADR-141 (a described meal is read dish by dish), ADR-111 (display tools end a turn)

---

## Context

On 2026-12-20 the owner photographed a pan of lentils in the coach and asked « Décris moi mon
repas ». The stored turn shows what happened: the model wrote a paragraph about the lentils, called
`explainDayScores` (a « Scores du jour » card), called `updatePlannedSession` (a « Modifier une
séance · Échec » card), wrote about the day's rest verdict, and asked to cancel a run. Three model
steps for a meal description, two cards unrelated to the question, and no figures for the meal.

Two faults sat under it:

- **The question was classified `nutrition`**, which offers only the read tools and `logFoods`.
  `updatePlannedSession` was not offered: the model named it from memory, the SDK answered « no
  such tool », and the route streamed that refused call as a tool part. The app drew it as a failed
  proposal.
- **The coach estimated the meal in prose.** The food log already reads a meal photo far better
  (ADR-141, ADR-216): dishes, foods matched to Ciqual or Open Food Facts, grams read off the scale
  cues, per-food confidence, the day's targets. The coach did not use it.

## Decision

1. **A photo that may be a meal is read as a meal first.** When the question carries a JPEG and
   its intent is `nutrition` or `general`, with no word naming a pain, a watch screen, a session or
   equipment (`readsAsMealPhoto`), the route runs the food log's own read (`describedMeal`, moved
   out of the describe handler into `lib/nutrition/food-log/described-meal.ts`) with the
   athlete's words as the description, so « 200 g de lentilles » sets the grams. It runs after the
   guard (consent, Pro, rate limit, budget, the coach's daily photo cap), so a refused turn pays
   for nothing. No meal on the photo (422 from the reader) or a read that fails: the turn goes on as
   ADR-215's general photo turn, its prompt rebuilt for that scope.
2. **The meal lands as one card before the coach writes.** The stream opens with a `data-meal`
   part whose payload is the describe answer (dishes, foods, grams, macros, source, confidence, the
   computed reading). Clients draw it as the meal's card; the app's « Ajouter au journal » opens
   the food log's review on it, so nothing is logged before the athlete says so, through the same
   batch as « Décrire un repas ».
3. **The coach answers about that meal only.** The meal turn's scope reads the note, the
   memory, the goals, health, nutrition and the days ahead, never the day's verdict, does not read
   the agenda, and offers one tool, `suggestFollowUps`. The prompt gets the meal's lines and total
   and is told the card is shown: two to four sentences on how the meal serves the day, one
   concrete tip, no training talk unless asked, no list of what the card says.
4. **A call to a tool the turn did not offer is never shown.** `isInactiveToolChunk` drops every
   chunk of such a call from the stream, so it is neither drawn, saved nor traced. The model still
   reads the refusal and goes on. The app also draws no card for a calendar call that failed
   before an approval was asked.
5. **Later turns know the meal.** The thread keeps the `data-meal` part (a few hundred bytes, no
   photo); `convertDataPart` hands it to the model on later turns as « [Carte repas montrée à
   l'athlète] » with its lines, so « Ajoute 200 g de lentilles » or « Et avec du riz ? » build on
   the same estimate.

## Consequences

- A meal photo costs one structured read and one short coach step. The recorded turn cost three
  steps and two read tools. The read is the food log's, so its accuracy work (the eval script
  `apps/api/scripts/eval-food-describe.ts`, Ciqual matching, confidence) now serves the coach too.
- The wait before the first word includes the read (a few seconds, `reasoning: 'low'`). The app
  says « Lecture de ta photo » meanwhile, and the card arrives before the words.
- The coach's photo cap (ADR-215) still counts the turn; the meal-photo allowance of ADR-216 is
  not spent by the coach, which is Pro-only.
- The web's coach ignores the `data-meal` part until it draws the card: there, the answer reads as
  before, without the figures.
- Not measured yet in production: the latency split (`mealMs` in the turn's timing log) and the
  share of photos read as meals. Read them from the `[coach-chat] timing` logs after a week.

## Amendment — the first real conversation (2026-12-20, 12:46–12:50)

The owner's next conversation, still served by the server before this ADR, was read turn by turn
from `Conversation` and `CoachTurnTrace` (8 traces that morning: median 4.3 s to the end of the
answer, the slowest 22.9 s with 18.2 s before the first word; 11 k to 26 k input tokens a turn).
Four faults, each now covered by a test replaying the athlete's own words
(`coach-meal-photo.test.ts`, « the recorded conversation of 2026-12-20 »):

1. **« Compte le nb de câbleries »** (dictation of « calories ») was refused as off-scope. The prompt
   now reads a word that makes no sense in a short question as a dictation slip, in the thread's
   light, and asks rather than refuses.
2. **« Ajoute ça à mon déjeuner du jour »** was classified `planning` (« ajoute »): the agenda and
   every tool, 20 k tokens, for one `logFoods`. A planning verb with a meal word and no training
   word is now `nutrition`, photo or not; « ajoute une séance avant le déjeuner » stays `planning`.
3. **The logged meal was a new guess** (60 kcal/100 g) rather than the estimate already given. The
   meal card's text for later turns now carries each food's per-100 g values, and `logFoods` is told
   to reuse a card's foods, grams and values as they are.
4. **A photo with no food, asked « Estime le nb de calorie de ce repas »**, got the day's scores
   card and a paragraph on the athlete's fatigue « like this character » — 22.9 s. When the words
   ask about food and the reader sees no meal, the turn now answers one fixed sentence
   (`COACH_NO_MEAL_ON_PHOTO_REPLY`) with no model call. Words that ask about something else
   (« Et ça ? ») still reach the general coach.

The check that is neither the code nor its author: the same `CoachTurnTrace` query after the
deploy — meal turns with `Repas en photo` in their prompt, one step, no read-tool card, and the
latency of photo turns against this morning's figures.

## Amendment — the first turns on this server (2026-12-20, 13:49–13:55)

The logs of the deployed route show the read itself is the wait: a photo read took about 15 s
before the answer (13:49), and « Décris-moi ce dessert » hit the reader's 30 s timeout
(`mealMs: 30023`, `AbortError`), so the coach answered 32 s later without a card. « dessert » was
also outside the nutrition words, and the correction that followed (« Non c'est un tiramisu
maison ») went to the general coach, which talked about the night's fatigue.

- The coach waits for the read **12 s at most** (`MEAL_READ_BUDGET_MS`), then answers the photo
  itself: never again 30 s of nothing.
- « dessert », « assiette », « gâteau », « goûter », « en-cas » are nutrition words.
- A question with no intent words of its own, right after a meal card, stays `nutrition`
  (`isMealThread`).
- Every read logs `[food-describe] timing { ms, photo, dishes }`, and
  `yarn api bench:meal-photo <photo.jpg> [runs] ["words"]` times the read with `reasoning` at
  `none` and `low` on a real photo. The level the food log and the coach use moves only on its
  numbers, read against the eval (`eval:food-describe`) for accuracy.
