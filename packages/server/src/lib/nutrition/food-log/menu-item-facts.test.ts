import { describe, expect, it, vi } from 'vitest';

vi.mock('@sharpit/server/lib/ai/usage', () => ({ recordAiUsage: vi.fn() }));

import {
  isBrandOwnPage,
  isTrustedAnswer,
  menuItemPer100g,
  type MenuItemFacts,
} from './menu-item-facts';

const bigMac: MenuItemFacts = {
  found: true,
  name: 'Big Mac',
  servingGrams: 232,
  kcal: 530,
  protein: 27,
  carbs: 42,
  fat: 27,
  sugar: 8.5,
  saturatedFat: 10,
  fiber: null,
  salt: 2.2,
  sourceUrl: 'https://www.mcdonalds.fr/nos-produits/nos-burgers/big-mac',
};

describe('isBrandOwnPage', () => {
  it.each([
    ['https://www.mcdonalds.fr/nos-produits/nos-burgers/big-mac', "McDonald's"],
    ['https://www.mcdonalds.com/us/en-us/product/big-mac.html', "McDonald's"],
    ['https://www.burger-king.de/menu', 'Burger King'],
    ['https://www.pret.co.uk/en-GB/products', 'Pret'],
    ['https://www.bagelstein.com/produit/bagel-crispy-poulet/', 'Bagelstein'],
  ])('accepts %s for %s', (url, brand) => {
    expect(isBrandOwnPage(url, brand)).toBe(true);
  });

  it.each([
    ['https://www.voical.app/restaurant/bagelstein', 'Bagelstein'],
    ['https://fr.openfoodfacts.org/produit/2000000002603/big-mac-mcdonald-s', "McDonald's"],
    ['https://mcdonalds.calories-info.com/big-mac', "McDonald's"],
    ['https://www.ubereats.com/fr/store/bagelstein-pyramides/x', 'Bagelstein'],
    ['not a url', "McDonald's"],
    ['https://www.kf.fr/', 'KF'],
  ])('refuses %s for %s', (url, brand) => {
    expect(isBrandOwnPage(url, brand)).toBe(false);
  });
});

describe('isTrustedAnswer', () => {
  const searched = [bigMac.sourceUrl + '/', 'https://heycal.app/blog/calories-mcdo'];

  it("accepts figures read on the chain's page the search returned", () => {
    expect(isTrustedAnswer(bigMac, "McDonald's", searched)).toBe(true);
  });

  it('refuses an answer the model says it did not find', () => {
    expect(isTrustedAnswer({ ...bigMac, found: false }, "McDonald's", searched)).toBe(false);
  });

  it('refuses a page of the chain the search never returned', () => {
    const invented = { ...bigMac, sourceUrl: 'https://www.mcdonalds.fr/big-mac-nutrition' };
    expect(isTrustedAnswer(invented, "McDonald's", searched)).toBe(false);
  });

  it('refuses figures read on another site', () => {
    const elsewhere = { ...bigMac, sourceUrl: 'https://heycal.app/blog/calories-mcdo' };
    expect(isTrustedAnswer(elsewhere, "McDonald's", searched)).toBe(false);
  });
});

describe('menuItemPer100g', () => {
  it('reads a serving per 100 g, on the weight the chain gives', () => {
    expect(menuItemPer100g(bigMac, 200)).toEqual({
      servingGrams: 232,
      kcalPer100g: 228,
      proteinPer100g: 11.6,
      carbsPer100g: 18.1,
      fatPer100g: 11.6,
      sugarPer100g: 3.7,
      saturatedFatPer100g: 4.3,
      fiberPer100g: null,
      saltPer100g: 0.9,
    });
  });

  it('weighs the serving by the estimate when the chain gives no weight', () => {
    const label = menuItemPer100g({ ...bigMac, servingGrams: null }, 265);
    expect(label.servingGrams).toBe(265);
    expect(label.kcalPer100g).toBe(200);
  });
});
