/**
 * How long a meal photo takes to read, and what it reads, per reasoning level (ADR-219). The coach
 * waited 15 to 30 s for it in prod on 2026-12-20. Real model, one JPEG, no database (usage
 * recording fails soft). Needs `AI_GATEWAY_API_KEY`:
 *
 *   AI_GATEWAY_API_KEY=… yarn api bench:meal-photo ~/Desktop/repas.jpg [runs=3] ["mots"]
 */
import { readFileSync } from 'node:fs';
import { describeMealFromText } from '@sharpit/server/lib/nutrition/food-log/food-describe';
import { MEAL_PHOTO_PREFIX } from '@sharpit/server/lib/nutrition/food-log/food-describe-schema';

const [file, runsArg, words] = process.argv.slice(2);
if (!file) {
  console.error('Usage: yarn api bench:meal-photo <photo.jpg> [runs] ["words"]');
  process.exit(1);
}
const photo = MEAL_PHOTO_PREFIX + readFileSync(file).toString('base64');
const runs = Number(runsArg ?? 3);

for (const reasoning of ['none', 'low'] as const) {
  const times: number[] = [];
  for (let run = 0; run < runs; run += 1) {
    const startedAt = performance.now();
    try {
      const meal = await describeMealFromText({
        athleteId: 'bench',
        photo,
        description: words,
        reasoning,
      });
      times.push(performance.now() - startedAt);
      const foods = meal.dishes.flatMap((dish) =>
        dish.items.map((item) => `${item.name} ${item.grams} g`),
      );
      console.log(
        `${reasoning} #${run + 1}: ${Math.round(times.at(-1)!)} ms · ${meal.dishes.map((d) => d.name).join(' / ')} · ${foods.join(', ')}`,
      );
    } catch (error) {
      console.log(
        `${reasoning} #${run + 1}: ${(error as Error).name} after ${Math.round(performance.now() - startedAt)} ms`,
      );
    }
  }
  const sorted = [...times].sort((a, b) => a - b);
  console.log(
    `${reasoning}: median ${Math.round(sorted[Math.floor(sorted.length / 2)] ?? NaN)} ms over ${times.length} reads\n`,
  );
}
