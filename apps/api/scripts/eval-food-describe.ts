/**
 * Live eval of « Décrire un repas »: real model, golden descriptions. Checks what no mocked test
 * can — that dishes are told apart, a dish known as a whole stays one line, stated grams are
 * kept and the meal's energy lands in a range worked out from the Ciqual table; then that a
 * chain's menu item is read on the chain's own page, in the right country (ADR-179).
 * Needs `AI_GATEWAY_API_KEY`; no database (usage recording fails soft). Run after any change to
 * the prompt or the model:
 *
 *   AI_GATEWAY_API_KEY=… yarn api eval:food-describe
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describeMealFromText } from '@sharpit/server/lib/nutrition/food-log/food-describe';
import {
  searchMenuItemFacts,
  type MenuItemFacts,
} from '@sharpit/server/lib/nutrition/food-log/menu-item-facts';

type Fixture = {
  description: string;
  /** Fewest and most dishes a careful reader would count. */
  dishes: [number, number];
  /** One pattern per expected dish name, in order; extra dishes are allowed within `dishes`. */
  names: string[];
  /** Dishes that must stay one line, never split into ingredients. */
  whole?: string[];
  /** Foods that must be counted, by their table name — the ones a dish's name only implies. */
  foods?: string[];
  /** Stated weights that must come back as they were said. */
  grams?: number[];
  kcal: [number, number];
  /** One pattern per food whose chain must be named, in any order. */
  brands?: string[];
  /** The country the description states (`null`: none); left unchecked when absent. */
  country?: string | null;
};

/** One item of a chain's menu in one country, against what the chain's own page states. */
type MenuFixture = {
  brand: string;
  name: string;
  country: string;
  /** The published energy of a serving, with room for a recipe change; null: nothing published. */
  kcal: [number, number] | null;
  host: string | null;
};

const menuFixtures = JSON.parse(
  readFileSync(path.join(import.meta.dirname, 'eval-menu-item-fixtures.json'), 'utf8'),
) as MenuFixture[];

const fixtures = JSON.parse(
  readFileSync(path.join(import.meta.dirname, 'eval-food-describe-fixtures.json'), 'utf8'),
) as Fixture[];

const median = (values: number[]) =>
  Math.round([...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? NaN);

/** Reads every fixture, together; answers how many were not read as expected, and how fast. */
async function run(): Promise<number> {
  let failed = 0;
  const firstFoods: number[] = [];
  const totals: number[] = [];
  const reads = fixtures.map(async (fixture) => {
    const startedAt = performance.now();
    let firstFood: number | null = null;
    const meal = await describeMealFromText({
      athleteId: 'eval',
      description: fixture.description,
      onPartial: () => {
        firstFood ??= performance.now() - startedAt;
      },
    });
    totals.push(performance.now() - startedAt);
    firstFoods.push(firstFood ?? totals.at(-1)!);
    return meal;
  });
  const meals = await Promise.all(reads);
  for (const [index, fixture] of fixtures.entries()) {
    const { dishes, country } = meals[index]!;
    const items = dishes.flatMap((dish) => dish.items);
    const kcal = Math.round(
      items.reduce((sum, item) => sum + (item.kcalPer100g * item.grams) / 100, 0),
    );
    const named = (pattern: string) =>
      dishes.find((dish) => new RegExp(pattern, 'i').test(dish.name));
    const failures = [
      (dishes.length < fixture.dishes[0] || dishes.length > fixture.dishes[1]) &&
        `${dishes.length} dishes, expected ${fixture.dishes.join('–')}`,
      ...fixture.names.map((pattern) => !named(pattern) && `no dish named /${pattern}/`),
      ...(fixture.whole ?? []).map(
        (pattern) =>
          (named(pattern)?.items.length ?? 1) > 1 && `/${pattern}/ split into ingredients`,
      ),
      ...(fixture.foods ?? []).map(
        (pattern) =>
          !items.some((item) => new RegExp(pattern, 'i').test(item.searchName)) &&
          `no food /${pattern}/`,
      ),
      ...(fixture.grams ?? []).map(
        (grams) => !items.some((item) => item.grams === grams) && `no food at ${grams} g`,
      ),
      ...(fixture.brands ?? []).map(
        (pattern) =>
          !items.some((item) => new RegExp(pattern, 'i').test(item.brand ?? '')) &&
          `no food of chain /${pattern}/`,
      ),
      fixture.country !== undefined &&
        country !== fixture.country &&
        `country ${country}, expected ${fixture.country}`,
      (kcal < fixture.kcal[0] || kcal > fixture.kcal[1]) &&
        `${kcal} kcal, expected ${fixture.kcal.join('–')}`,
    ].filter((failure): failure is string => Boolean(failure));

    failed += failures.length > 0 ? 1 : 0;
    console.log(`${failures.length > 0 ? 'FAIL' : 'ok  '} ${fixture.description}`);
    for (const dish of dishes) {
      const foods = dish.items
        .map((item) => `${item.emoji ?? '—'} ${item.searchName} ${item.grams} g`)
        .join(', ');
      console.log(`       ${dish.name}: ${foods}`);
    }
    console.log(
      `       ${kcal} kcal${failures.map((failure) => `\n       ✗ ${failure}`).join('')}`,
    );
  }

  console.log(`\n${fixtures.length - failed}/${fixtures.length} descriptions read as expected`);
  console.log(
    `first food ${median(firstFoods)} ms, whole meal ${median(totals)} ms (medians), slowest ${Math.round(Math.max(...totals))} ms\n`,
  );
  return failed;
}

/** Why a menu item was not read as its chain publishes it; null when it was. */
function menuFailure(fixture: MenuFixture, facts: MenuItemFacts | null): string | null {
  if (fixture.kcal === null) {
    return facts
      ? `read ${facts.kcal} kcal on ${facts.sourceUrl}, expected nothing published`
      : null;
  }
  if (!facts) {
    return 'nothing read';
  }
  if (facts.kcal < fixture.kcal[0] || facts.kcal > fixture.kcal[1]) {
    return `${facts.kcal} kcal, expected ${fixture.kcal.join('–')}`;
  }
  return new URL(facts.sourceUrl).hostname.endsWith(fixture.host ?? '')
    ? null
    : `read on ${facts.sourceUrl}, expected ${fixture.host}`;
}

/** Searches every menu fixture on the live web; answers how many were not read as published. */
async function runMenu(): Promise<number> {
  let failed = 0;
  for (const fixture of menuFixtures) {
    const facts = await searchMenuItemFacts({ athleteId: 'eval', ...fixture });
    const failure = menuFailure(fixture, facts);
    failed += failure ? 1 : 0;
    const read = facts
      ? `${facts.kcal} kcal, ${facts.servingGrams ?? '?'} g — ${facts.sourceUrl}`
      : 'nothing published';
    console.log(
      `${failure ? 'FAIL' : 'ok  '} ${fixture.brand} · ${fixture.name} · ${fixture.country}`,
    );
    console.log(`       ${read}${failure ? `\n       ✗ ${failure}` : ''}`);
  }
  console.log(
    `\n${menuFixtures.length - failed}/${menuFixtures.length} menu items read as published`,
  );
  return failed;
}

void run()
  .then(async (failed) => failed + (await runMenu()))
  .then((failed) => process.exit(failed > 0 ? 1 : 0));
