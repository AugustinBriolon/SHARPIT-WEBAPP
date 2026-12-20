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
