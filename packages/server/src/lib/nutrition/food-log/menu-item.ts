import type { FoodProduct } from '@prisma/client';
import { normalizeFoodText } from '@sharpit/app/lib/nutrition/food-log/food-search-ranking';
import { prisma } from '@sharpit/db/client';
import { customHealth } from './food-log-service';
import { menuItemPer100g, searchMenuItemFacts } from './menu-item-facts';

/**
 * A chain's menu item in one country (ADR-179): the one already read for any athlete, else
 * searched on the chain's own site and kept. Null when the chain publishes nothing usable —
 * the caller keeps its estimate.
 */
export async function findMenuItem(input: {
  athleteId: string;
  brand: string;
  name: string;
  country: string;
  /** Weighs the serving when the chain's page does not. */
  fallbackGrams: number;
}): Promise<FoodProduct | null> {
  const known = await prisma.foodProduct.findMany({
    where: {
      source: 'MENU',
      country: input.country,
      brand: { equals: input.brand, mode: 'insensitive' },
    },
  });
  // shortcut: only the same name is a hit, so « Big Mac » never reads « Big Mac Chicken »; a
  // variant spelling pays one more search. Upgrade to a stored alias if searches repeat.
  const named = (name: string) =>
    known.find((product) => normalizeFoodText(product.name) === normalizeFoodText(name));
  const cached = named(input.name);
  if (cached) {
    return cached;
  }

  const facts = await searchMenuItemFacts(input).catch((error: unknown) => {
    console.error('[menu-item] search', error);
    return null;
  });
  if (!facts) {
    return null;
  }
  const name = facts.name || input.name;
  const label = menuItemPer100g(facts, input.fallbackGrams);
  return (
    named(name) ??
    prisma.foodProduct.create({
      data: {
        source: 'MENU',
        name,
        brand: input.brand,
        country: input.country,
        sourceUrl: facts.sourceUrl,
        servingLabel: name,
        ...label,
        health: customHealth(label),
      },
    })
  );
}

/** A menu item is eaten by the unit: the described weight becomes whole servings, at least one. */
export function wholeServingsGrams(describedGrams: number, servingGrams: number | null): number {
  if (!servingGrams) {
    return describedGrams;
  }
  return Math.max(1, Math.round(describedGrams / servingGrams)) * servingGrams;
}
