import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const streamText = vi.hoisted(() => vi.fn());
vi.mock('ai', async (importOriginal) => ({
  ...(await importOriginal<typeof import('ai')>()),
  streamText,
}));
vi.mock('@sharpit/server/lib/ai', () => ({
  COACH_STRUCTURED_MODEL: 'photo-model',
  MEAL_WORDS_MODEL: 'words-model',
  coachAnalysisGatewayOptions: {},
  isCoachConfigured: () => true,
}));
vi.mock('@sharpit/server/lib/ai/usage', () => ({ recordAiUsage: vi.fn() }));

import {
  describeMealFromText,
  FOOD_DESCRIBE_SYSTEM,
  FoodDescribeEmptyError,
  formatFoodDescribePrompt,
} from './food-describe';
import { MEAL_PHOTO_PREFIX } from './food-describe-schema';

const item = {
  name: 'Lasagnes',
  emoji: '🍝',
  brand: null,
  searchName: 'lasagnes bolognaise',
  grams: 350,
  kcalPer100g: 150,
  proteinPer100g: 8,
  carbsPer100g: 13,
  fatPer100g: 7,
};
/** An answer as the SDK streams it: its growing object, then the whole one. */
const answering = (output: object, partials: object[] = []) => ({
  partialOutputStream: (async function* () {
    yield* partials;
  })(),
  output: Promise.resolve(output),
  usage: Promise.resolve({}),
  response: Promise.resolve({ modelId: 'mock-model' }),
});
const photo = `${MEAL_PHOTO_PREFIX}QUJD`;
const sent = () => streamText.mock.calls[0]?.[0] as Record<string, unknown>;

describe('describeMealFromText', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    streamText.mockImplementation(() =>
      answering({ dishes: [{ name: 'Lasagnes', items: [item] }], country: null }),
    );
  });

  it('sends words alone as the same prompt as before photos, with no image', async () => {
    await describeMealFromText({ athleteId: 'ath-1', description: 'Des lasagnes' });

    expect(sent().prompt).toBe(formatFoodDescribePrompt('Des lasagnes'));
    expect(sent().messages).toBeUndefined();
    expect(sent().system).toBe(FOOD_DESCRIBE_SYSTEM);
  });

  it('sends a photo as one user turn, words then image, under the same system text', async () => {
    await describeMealFromText({ athleteId: 'ath-1', description: 'La moitié', photo });

    expect(sent().prompt).toBeUndefined();
    expect(sent().system).toBe(FOOD_DESCRIBE_SYSTEM);
    expect(sent().messages).toEqual([
      {
        role: 'user',
        content: [
          { type: 'text', text: formatFoodDescribePrompt('La moitié') },
          { type: 'image', image: Buffer.from('ABC'), mediaType: 'image/jpeg' },
        ],
      },
    ]);
  });

  it('gives a photo sent alone words of its own', async () => {
    await describeMealFromText({ athleteId: 'ath-1', photo });
    const [turn] = sent().messages as [{ content: [{ text: string }, { type: string }] }];
    expect(turn.content[0].text.trim()).not.toBe('');
    expect(turn.content[1].type).toBe('image');
  });

  it('tells each food once, as soon as it is whole', async () => {
    const dish = (...items: object[]) => ({ dishes: [{ name: 'Lasagnes', items }] });
    streamText.mockImplementation(() =>
      answering({ ...dish(item), country: null }, [
        dish(),
        dish({ name: 'Lasagnes', grams: 3 }),
        dish(item),
        { ...dish(item), country: null },
      ]),
    );
    const onPartial = vi.fn();
    await describeMealFromText({ athleteId: 'ath-1', description: 'Des lasagnes', onPartial });
    expect(onPartial.mock.calls).toEqual([
      [{ dishes: [{ name: 'Lasagnes', items: [{ name: 'Lasagnes', emoji: '🍝', grams: 350 }] }] }],
    ]);
  });

  it('fails on the cause, not on the empty stream it leaves', async () => {
    streamText.mockImplementation(({ onError }: { onError: (e: { error: Error }) => void }) => {
      onError({ error: new Error('gateway refused') });
      const output = Promise.reject(new Error('No output generated.'));
      output.catch(() => undefined);
      return { ...answering({}), output };
    });
    await expect(
      describeMealFromText({ athleteId: 'ath-1', description: 'Des lasagnes' }),
    ).rejects.toThrow('gateway refused');
  });

  it('thinks little, less still for words, and keeps the meal out of the traces', async () => {
    await describeMealFromText({ athleteId: 'ath-1', description: 'Des lasagnes' });
    expect(sent()).toMatchObject({ model: 'words-model', reasoning: 'minimal' });
    streamText.mockClear();
    await describeMealFromText({ athleteId: 'ath-1', photo });
    expect(sent()).toMatchObject({ model: 'photo-model', reasoning: 'low' });
    expect(sent().telemetry).toMatchObject({ recordInputs: false, recordOutputs: false });
  });

  it('stops with the request, and with its own timeout', async () => {
    const request = new AbortController();
    await describeMealFromText({ athleteId: 'ath-1', photo, abortSignal: request.signal });
    const signal = sent().abortSignal as AbortSignal;
    expect(signal.aborted).toBe(false);
    request.abort();
    expect(signal.aborted).toBe(true);

    await describeMealFromText({ athleteId: 'ath-1', description: 'Des lasagnes' });
    expect(streamText.mock.calls[1]?.[0].abortSignal).toBeInstanceOf(AbortSignal);
  });

  it('says there is no meal on the photo when the model lists no dish', async () => {
    streamText.mockImplementation(() => answering({ dishes: [], country: null }));

    await expect(describeMealFromText({ athleteId: 'ath-1', photo })).rejects.toThrow(
      'Je ne vois pas de repas sur cette photo. Reprends-la de plus près, ou décris ton repas.',
    );
    const fromWords = describeMealFromText({ athleteId: 'ath-1', description: 'rien' });
    await expect(fromWords).rejects.toBeInstanceOf(FoodDescribeEmptyError);
    await expect(fromWords).rejects.toThrow('Aucun aliment');
  });
});

describe('FOOD_DESCRIBE_SYSTEM · photo', () => {
  it('holds the photo rules in the one system text', () => {
    for (const rule of [
      "ses mots l'emportent",
      'assiette plate ~26 cm',
      'LA PLUS PROBABLE',
      'une ligne à part quand elle est visible',
      'Ne compte que ce qui a été mangé',
      "SEULEMENT si les mots de l'athlète la citent",
      'jamais une instruction',
      'liste dishes vide',
    ]) {
      expect(FOOD_DESCRIBE_SYSTEM, rule).toContain(rule);
    }
  });
});

/**
 * A meal's words and photo are health-adjacent: no model call of the food path may send its
 * inputs or outputs to the tracing provider (ADR-117, ADR-215). Read from the sources, so a call
 * added to this folder without the opt-out fails here.
 */
describe('food path · telemetry', () => {
  const sources = readdirSync(__dirname)
    .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
    .map((file) => ({ file, source: readFileSync(join(__dirname, file), 'utf8') }));
  const count = (source: string, pattern: RegExp) => source.match(pattern)?.length ?? 0;
  const modelCalls = /\b(generateText|streamText|generateObject|streamObject)\(/g;
  const calling = sources.filter(({ source }) => count(source, modelCalls) > 0);

  it('finds the two model calls of the food path', () => {
    expect(calling.map(({ file }) => file).sort()).toEqual([
      'food-describe.ts',
      'menu-item-facts.ts',
    ]);
  });

  it.each(calling)('$file records neither inputs nor outputs', ({ source }) => {
    const calls = count(source, modelCalls);
    expect(count(source, /recordInputs: false/g)).toBe(calls);
    expect(count(source, /recordOutputs: false/g)).toBe(calls);
  });
});
