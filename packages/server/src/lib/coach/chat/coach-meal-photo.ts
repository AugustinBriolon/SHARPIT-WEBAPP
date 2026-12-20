import type { CoachIntent, CoachRequestScope } from './coach-request-scope';
import {
  describedMeal,
  type DescribedMeal,
} from '@sharpit/server/lib/nutrition/food-log/described-meal';
import { FoodDescribeEmptyError } from '@sharpit/server/lib/nutrition/food-log/food-describe';
import { MEAL_PHOTO_PREFIX } from '@sharpit/server/lib/nutrition/food-log/food-describe-schema';

/**
 * A meal photographed into the coach (ADR-219). The photo is read by the food log's own reader —
 * dishes, foods resolved against Ciqual / Open Food Facts, grams, macros, confidence — and lands as
 * one card (`data-meal`) before the coach writes. The coach then answers about that meal only:
 * no read tool, no calendar tool, no other card. One structured read and one short step, where a
 * general turn took up to four steps and drew the day's scores and a failed session card.
 */
export const COACH_MEAL_PART = 'data-meal';

type LoosePart = { type?: unknown; mediaType?: unknown; url?: unknown; text?: unknown };
type LooseMessage = { role?: unknown; parts?: unknown };

/** Intents a photo of food can come with; a pain, a watch screen or a session's photo cannot. */
const MEAL_INTENTS: ReadonlySet<CoachIntent> = new Set(['nutrition', 'general']);

/** Words that say the photo is not a meal: the general coach reads it then. */
const NOT_A_MEAL =
  /douleur|bless|genou|cheville|dos|epaule|montre|ecran|seance|course|velo|natation|materiel|chaussure|posture/;

function normalize(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** The photo and words of the question being answered, when it carries a JPEG. */
export function lastQuestionPhoto(messages: unknown): { photo: string; words: string } | null {
  const last = Array.isArray(messages) ? (messages.at(-1) as LooseMessage | null) : null;
  if (last?.role !== 'user' || !Array.isArray(last.parts)) {
    return null;
  }
  const parts = last.parts as LoosePart[];
  const photo = parts.find(
    (part) =>
      part?.type === 'file' &&
      typeof part.url === 'string' &&
      part.url.startsWith(MEAL_PHOTO_PREFIX),
  )?.url as string | undefined;
  if (!photo) {
    return null;
  }
  const words = parts
    .filter((part) => part?.type === 'text' && typeof part.text === 'string')
    .map((part) => part.text as string)
    .join('\n')
    .trim();
  return { photo, words };
}

/** Whether the question's photo is read as a meal first. Pure. */
export function readsAsMealPhoto(intent: CoachIntent, words: string): boolean {
  return MEAL_INTENTS.has(intent) && (intent === 'nutrition' || !NOT_A_MEAL.test(normalize(words)));
}

/** The question's photo and words when they are read as a meal first, else null. */
export function mealPhotoQuestion(
  messages: unknown,
  intent: CoachIntent,
): { photo: string; words: string } | null {
  const question = lastQuestionPhoto(messages);
  return question && readsAsMealPhoto(intent, question.words) ? question : null;
}

/** A meal photo turn: the meal and the day only, one card, follow-ups, no thinking first. */
export function mealPhotoScope(scope: CoachRequestScope): CoachRequestScope {
  return {
    ...scope,
    intent: 'nutrition',
    sections: new Set(['note', 'durableMemory', 'goals', 'health', 'nutrition', 'upcoming']),
    readsAgenda: false,
    tools: ['suggestFollowUps'],
  };
}

/** The longest a coach turn waits for the meal's read before answering without it. */
export const MEAL_READ_BUDGET_MS = 12_000;

/** Whether the coach's last answer carried a meal card: a short follow-up is about that meal. */
export function isMealThread(messages: unknown): boolean {
  if (!Array.isArray(messages)) {
    return false;
  }
  const lastAnswer = [...messages]
    .reverse()
    .find((message) => (message as LooseMessage | null)?.role === 'assistant');
  const parts = (lastAnswer as LooseMessage | undefined)?.parts;
  return (
    Array.isArray(parts) && (parts as LoosePart[]).some((part) => part?.type === COACH_MEAL_PART)
  );
}

/** What a photo gets when its words speak of food and the reader saw none: one sentence, no model. */
export const COACH_NO_MEAL_ON_PHOTO_REPLY =
  'Je ne vois pas de repas sur cette photo. Reprends-la au-dessus de l’assiette, ou décris ton repas en quelques mots.';

/**
 * The meal on the photo; `'no-meal'` when the reader saw none; null when it could not read it now
 * (the general coach then answers the photo). The athlete's words name and correct the photo.
 */
export async function readMealPhoto(input: {
  athleteId: string;
  photo: string;
  words: string;
  abortSignal: AbortSignal;
}): Promise<DescribedMeal | 'no-meal' | null> {
  try {
    // Past this the athlete is better served by the coach answering the photo itself: the read
    // took 15 to 30 s in prod (2026-12-20), the whole wait before the first word.
    const abortSignal = AbortSignal.any([
      input.abortSignal,
      AbortSignal.timeout(MEAL_READ_BUDGET_MS),
    ]);
    return await describedMeal({
      athleteId: input.athleteId,
      description: input.words || undefined,
      photo: input.photo,
      country: null,
      isProPhoto: true,
      abortSignal,
    });
  } catch (error) {
    if (error instanceof FoodDescribeEmptyError) {
      return 'no-meal';
    }
    console.error('[coach-chat] meal photo', { name: (error as Error)?.name });
    return null;
  }
}

const round = (value: number) => Math.round(value);

type SummedFood = {
  name: string;
  grams: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  per100g?: { kcal: number; protein: number; carbs: number; fat: number };
};
type SummedMeal = { dishes: { name: string; items: SummedFood[] }[] };

/** « (100 g : 116 kcal, P 9, G 17.3, L 0.5) »: what logFoods takes, so a meal logged later keeps the card's figures. */
function per100(food: SummedFood): string {
  const p = food.per100g;
  return p ? ` (100 g : ${p.kcal} kcal, P ${p.protein}, G ${p.carbs}, L ${p.fat})` : '';
}

/** The meal as one line per food, for the prompt and for later turns. */
export function mealSummary(meal: SummedMeal): string {
  const lines = meal.dishes.flatMap((dish) => [
    `- ${dish.name}`,
    ...dish.items.map(
      (item) =>
        `  · ${item.name} ≈ ${round(item.grams)} g : ${round(item.kcal)} kcal, P ${round(item.protein)} g, G ${round(item.carbs)} g, L ${round(item.fat)} g${per100(item)}`,
    ),
  ]);
  const items = meal.dishes.flatMap((dish) => dish.items);
  const sum = (key: 'kcal' | 'protein' | 'carbs' | 'fat') =>
    round(items.reduce((total, item) => total + item[key], 0));
  lines.push(
    `Total ≈ ${sum('kcal')} kcal, protéines ${sum('protein')} g, glucides ${sum('carbs')} g, lipides ${sum('fat')} g.`,
  );
  return lines.join('\n');
}

/** What the coach is told on a meal photo turn, after its usual prompt. */
export function mealPhotoInstructions(meal: SummedMeal): string {
  return `

## Repas en photo — la carte est déjà affichée
La photo a été lue et estimée (aliments rapprochés de Ciqual / Open Food Facts). L'athlète voit au-dessus de ta réponse une carte avec le plat, chaque aliment, ses grammes et ses macros, et un bouton pour l'ajouter à son journal :
${mealSummary(meal)}

Ta réponse, en 2 à 4 phrases :
- Ne répète ni la liste des aliments ni les chiffres de la carte. Si l'athlète a donné une quantité, elle est déjà dans la carte.
- Dis ce qui compte : comment ce repas sert sa journée (objectifs, ce qu'il reste, la séance proche s'il y en a une), et un conseil concret (compléter, ajuster la portion, quand le manger).
- Ne parle pas de forme du jour, de verdict ni de modifier une séance, sauf si l'athlète le demande.
- Une estimation reste une estimation : s'il manque une information qui change tout (la quantité, une sauce), dis-le en une phrase.
- N'appelle aucun autre outil que suggestFollowUps (deux questions courtes sur ce repas).`;
}

/** A meal card kept in a thread, told to the model on later turns (the photo itself is gone). */
export function mealPartAsText(data: unknown): string | undefined {
  const dishes = (data as { dishes?: unknown } | null)?.dishes;
  if (!Array.isArray(dishes)) {
    return undefined;
  }
  return `[Carte repas montrée à l'athlète]\n${mealSummary({ dishes: dishes as SummedMeal['dishes'] })}`;
}
