import { describe, expect, it } from 'vitest';
import { englishCopy, englishDeep } from './translate-copy';

describe('englishCopy', () => {
  it('translates a known French string', () => {
    expect(englishCopy('Prudence')).toBe('Caution');
    expect(englishCopy('Journée légère')).toBe('Light day');
  });

  it('fills a template, translating its parts', () => {
    expect(englishCopy("Repos aujourd'hui. Course au programme demain")).toBe(
      'Rest today. Run on the programme tomorrow',
    );
    expect(englishCopy('Index de fatigue : 42')).toBe('Fatigue index: 42');
  });

  it('translates joined sentences and « · » parts one by one', () => {
    expect(englishCopy('Journée légère · Prudence')).toBe('Light day · Caution');
    expect(englishCopy('Baisse l’intensité de la séance prévue. Un vrai repos aujourd’hui.')).toBe(
      'Lower the intensity of the planned session. Real rest today.',
    );
  });

  it('leaves unknown text, numbers and identifiers alone', () => {
    expect(englishCopy('Rien de connu ici')).toBe('Rien de connu ici');
    expect(englishCopy('2026-10-19')).toBe('2026-10-19');
    expect(englishCopy('TRAIN_EASY')).toBe('TRAIN_EASY');
  });
});

describe('englishDeep', () => {
  it('translates string values, never keys', () => {
    expect(englishDeep({ Prudence: 'Prudence', list: ['Journée légère', 3, null] })).toEqual({
      Prudence: 'Caution',
      list: ['Light day', 3, null],
    });
  });
});

describe('a meal photo answer (ADR-216)', () => {
  it('words the reading and the cap in English and leaves the contract values alone', () => {
    const photoQuota = {
      tier: 'free',
      limit: 3,
      remaining: 0,
      window: 'week',
      nextAt: '2026-12-24T08:00:00.000Z',
    };
    const item = { source: 'menu', confidence: 'medium', match: 'product' };
    expect(
      englishDeep({
        error: 'Tu as utilisé tes 3 photos de la semaine.',
        code: 'photo_cap',
        photoQuota,
        items: [item, { source: 'estimate', confidence: 'low' }, { source: 'own' }],
        reading: {
          sentences: [
            "Ce repas couvre 32 % de ta cible d'énergie du jour et 27 % de ta cible de protéines.",
            "Avec ce repas, il te reste 60 g de protéines à trouver aujourd'hui.",
            'Ta séance commence dans 2 h 30 : ce repas apporte 90 g de glucides.',
          ],
        },
      }),
    ).toEqual({
      error: "You've used your 3 photos for the week.",
      code: 'photo_cap',
      photoQuota,
      items: [item, { source: 'estimate', confidence: 'low' }, { source: 'own' }],
      reading: {
        sentences: [
          "This meal covers 32% of today's energy target and 27% of your protein target.",
          'With this meal, you have 60 g of protein left to find today.',
          'Your session starts in 2 h 30: this meal brings 90 g of carbohydrates.',
        ],
      },
    });
    expect(
      englishDeep({ tier: 'pro', window: 'day', source: 'eaten', confidence: 'high' }),
    ).toEqual({ tier: 'pro', window: 'day', source: 'eaten', confidence: 'high' });
  });

  it.each([
    [
      'Avec ce repas, ta cible de protéines du jour est atteinte.',
      "With this meal, you reach today's protein target.",
    ],
    [
      'Avec ce repas, tu dépasses ta cible de protéines du jour de 20 g.',
      "With this meal, you go 20 g over today's protein target.",
    ],
    [
      "Ce repas couvre 40 % de ta cible d'énergie du jour.",
      "This meal covers 40% of today's energy target.",
    ],
    [
      'Ce repas couvre 25 % de ta cible de protéines du jour.',
      "This meal covers 25% of today's protein target.",
    ],
    [
      'Ta séance commence dans 45 min : ce repas apporte 90 g de glucides.',
      'Your session starts in 45 min: this meal brings 90 g of carbohydrates.',
    ],
    [
      'Tu as fini ta séance il y a moins de deux heures : ce repas apporte 90 g de glucides.',
      'You finished your session less than two hours ago: this meal brings 90 g of carbohydrates.',
    ],
  ])('words « %s »', (french, english) => {
    expect(englishCopy(french)).toBe(english);
  });
});

describe('dates', () => {
  it('turns French date words into English next to a day number', () => {
    expect(englishCopy('jeudi 12 oct.')).toBe('Thursday 12 Oct');
    expect(englishCopy('1er mars')).toBe('1 March');
    expect(englishCopy('Mars')).toBe('Mars');
  });
});
