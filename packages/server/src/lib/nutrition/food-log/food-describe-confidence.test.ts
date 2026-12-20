import { describe, expect, it } from 'vitest';
import {
  ciqualAlternatives,
  describedConfidence,
  describedSource,
} from './food-describe-confidence';
import { isPlausibleMatch } from './food-describe-resolve';

describe('describedSource', () => {
  it.each([
    ['generic', 'ciqual'],
    ['product', 'product'],
    ['own', 'own'],
    ['eaten', 'eaten'],
    ['menu', 'menu'],
    [null, 'estimate'],
  ] as const)('names %s as %s', (match, source) => {
    expect(describedSource(match)).toBe(source);
  });
});

describe('describedConfidence', () => {
  it.each([
    ['a table food whose energy agrees', 'generic', 150, 165, 'high'],
    ['a light food 25 kcal apart', 'generic', 20, 45, 'high'],
    ['a table food kept on the gate tolerance', 'generic', 150, 230, 'medium'],
    ['a personal food whose energy agrees', 'eaten', 300, 280, 'high'],
    ['a personal food kept on the gate tolerance', 'own', 100, 155, 'medium'],
    ['any Open Food Facts hit, however close', 'product', 150, 150, 'medium'],
    ["a chain's own figure, whatever the model guessed", 'menu', 200, 500, 'high'],
    ["the model's own estimate", null, 150, null, 'low'],
  ] as const)('%s', (_case, match, estimated, product, expected) => {
    expect(describedConfidence(match, estimated, product)).toBe(expected);
  });

  it('calls medium only what the plausibility gate would still let through', () => {
    // Past 25 kcal apart, every pair between « close » and the gate's bound is a match kept.
    for (let estimated = 100; estimated <= 600; estimated += 20) {
      for (const ratio of [1.3, 1.45, 1.6]) {
        const product = Math.floor(estimated * ratio);
        expect(isPlausibleMatch(estimated, product)).toBe(true);
        expect(describedConfidence('generic', estimated, product)).toBe('medium');
      }
    }
  });
});

describe('ciqualAlternatives', () => {
  it('offers at most two other table foods of the same search, never the chosen one', () => {
    const alternatives = ciqualAlternatives('riz blanc cuit', 'Riz blanc, cuit, non salé', 145);
    expect(alternatives.length).toBeGreaterThan(0);
    expect(alternatives.length).toBeLessThanOrEqual(2);
    for (const alternative of alternatives) {
      expect(alternative.name).not.toBe('Riz blanc, cuit, non salé');
      expect(alternative.source).toBe('ciqual');
      expect(alternative.per100g.kcal).toBeGreaterThan(0);
    }
  });

  // What the words alone find: raw rice for a cooked plate, a sandwich for a sauce, an oil for a fruit.
  it.each([
    ['riz', 145, /cru/],
    ['mayonnaise', 700, /Sandwich/],
    ['avocat', 160, /Huile/],
  ])(
    'offers for « %s » only foods the energy gate lets through',
    (searchName, estimatedKcal, refused) => {
      const alternatives = ciqualAlternatives(searchName, 'Aucun', estimatedKcal);
      expect(alternatives.length).toBeLessThanOrEqual(2);
      for (const alternative of alternatives) {
        expect(isPlausibleMatch(estimatedKcal, alternative.per100g.kcal)).toBe(true);
        expect(alternative.name).not.toMatch(refused);
      }
    },
  );

  it('offers nothing when the table knows no such food', () => {
    expect(ciqualAlternatives('zzqx', 'Zzqx', 100)).toEqual([]);
  });
});
