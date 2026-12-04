# ADR-179: A chain's food is read on the chain's own page, for the country it was eaten in

**Status:** Accepted
**Date:** 2026-12-04
**Author:** Augustin Briolon (with Claude Code)
**Related:** [ADR-141](./ADR-141-a-described-meal-is-read-dish-by-dish.md), [ADR-066](./ADR-066-own-foods-are-scored-from-their-label-on-every-read.md), [ADR-069](./ADR-069-food-search-reads-the-athletes-history-and-trusts-verified-data.md), [ADR-134](./ADR-134-a-meal-logged-whole-is-a-group-naming-its-foods.md)

---

## Context

« Décrire un repas » (ADR-141) read « ce midi au Bagelstein, leur cookie chocolat au lait, le bagel
crispy poulet et leur citronnade » as three generic foods. The prompt asked for names « sans
marque », and nothing looked anything up: a chain's item became the nearest Ciqual line or the
model's guess.

The athlete asked for real references tied to the shop, and adapted to the country: the same item
is not the same food everywhere. Read on the chains' own pages on 2026-12-04, a Big Mac is
530 kcal on `mcdonalds.fr` and 580–590 kcal on `mcdonalds.com/us`.

A spike against the live web, through the AI Gateway's `perplexitySearch` tool, showed three things:

- With the country passed to the search, the model answers from the country's own site
  (`mcdonalds.fr` for `FR`, `mcdonalds.com/us` for `US`), in 4 to 15 s at `reasoning: 'low'`
  (20 s at the default).
- Bagelstein publishes no nutrition figures. For its bagel the model answered « not found »; for
  its cookie it answered 280 kcal read on `voical.app`, a calorie-counting application — figures
  nobody can trace to the chain.
- Nothing stores where the athlete is: `AthleteProfile` has a language and a home location, no
  country.

---

## Decision

1. **The model names the chain.** Each food carries `brand`, the chain the athlete cites under its
   official name (« McDo » → « McDonald's »), or null. The result carries `country`, the ISO 3166-1
   code of the place the athlete says they ate in, or null.
2. **The menu's country** is the place stated in the description, else the phone's region (the
   request's optional `country`, sent by the iPhone), else `FR`.
3. **A food with a chain is first looked up as a menu item** (`findMenuItem`): the item already
   stored for that chain, name and country, else one web search in that country.
4. **Only the chain's own page is believed** (`isTrustedAnswer`). The answer is kept when the model
   says it found the figures, the page it cites is one the search really returned, and that page's
   registered domain reads as the chain's name (« mcdonalds.fr », « burger-king.de »). Anything
   else — a calorie site, a delivery platform, a URL the model wrote itself — is dropped and the
   food goes through the catalogs and the estimate as before (ADR-141).
5. **A menu item is a `FoodProduct` of source `MENU`**, with its `country` and its `sourceUrl`,
   stored once and shared by every athlete. Its score is read from its label on every read, like
   an own food (ADR-066). It is loggable like an Open Food Facts or a Ciqual product.
6. **Values are stored per 100 g** from the published serving. When the page gives no weight, the
   model's estimate weighs the serving: the serving's own figures stay the chain's.
7. **A menu item is eaten by the unit:** the described weight becomes whole servings, at least one.
8. **The answer says where the figures come from:** `match: 'menu'`, and the product's `country`.
   The iPhone shows « Donnée de l'enseigne · États-Unis ».
9. **The live eval covers it** (`yarn api eval:food-describe`): two descriptions (chain named, chain
   and place named) and three menu items — Big Mac in France, Big Mac in the United States, each
   within the range its own page states and read on that page; a Bagelstein bagel, which must
   answer nothing.

---

## Options considered

### Option A — Search the chain's own page, per country, and keep it (chosen)

- Figures traceable to a page the athlete can open, different per country.
- One paid search per item and country for all athletes, then a database read.
- Only as good as what chains publish: Bagelstein's foods stay estimates.

### Option B — Accept any page that states figures

- Answers for more chains, Bagelstein included.
- The spike's cookie came from a calorie application whose figures cannot be checked against the
  chain; shown as real data, it is a guess with a source's authority.

### Option C — A curated database of chains per country

- Deterministic, fast, no search cost.
- No open source covers menus by country; keeping one current by hand is a job the project has
  nobody for.

### Option D — Open Food Facts entries of restaurant items

- Already integrated, free.
- Crowd-entered, mostly without a country, and the search spike returned two different « Big Mac »
  entries with no way to tell which menu they describe.

---

## Consequences

### Positive

- « Un Big Mac au McDo » reads 531 kcal with a score of 42 in France and 590 kcal with a score of
  39 « à New York », each with the page it was read on (local run, 2026-12-04).
- The second athlete to describe the same item pays no search: the stored item answered in the
  time of the description alone.
- A figure from a third-party site can no longer be shown as verified.

### Negative

- A chain that publishes nothing costs a search at every description and makes the athlete wait:
  the Bagelstein example took 29 s against about 5 s without a chain. Nothing remembers a miss.
- The page read is not always read the same: the United States Big Mac came back at 580 then
  590 kcal, with and without a serving weight. The first reading is the one kept.
- A chain whose site is not named after it, or which publishes a PDF on another domain, is refused
  and stays an estimate.
- An item is found again only under the same name: « Big Mac » and « BigMac » are two searches.
- The search is billed by the gateway on top of the tokens; its price was not measured here.

### Neutral

- No new environment variable: the search runs through `AI_GATEWAY_API_KEY`, already set.
- App builds already installed send no `country` and read French menus, except for a place named
  in the description. They show no caption for `match: 'menu'`.
- Menu items do not appear in the food search; they are reached by describing a meal, then from
  « déjà mangé ».
- One migration, additive: a `MENU` value, two nullable columns, one index on `FoodProduct`.

---

## References

- `packages/server/src/lib/nutrition/food-log/menu-item-facts.ts` (search, `isTrustedAnswer`,
  `isBrandOwnPage`), `menu-item.ts` (`findMenuItem`), `food-describe.ts` (prompt),
  `food-describe-resolve.ts`
- `packages/server/src/handlers/food-log/describe/handler.ts`
- `packages/db/prisma/migrations/20261204120000_menu_foods/`
- `apps/api/scripts/eval-food-describe.ts`, `eval-menu-item-fixtures.json`
- iPhone: `Features/Nutrition/FoodDescribePage.swift`, `Networking/FoodLogClient.swift`
