import { describe, expect, it } from 'vitest';
import { widgetForQuestion } from './coach-widget-question';

describe('the card a question calls for', () => {
  it.each([
    ['Qu’est-ce que j’ai de prévu demain ?', 'weekAhead'],
    ['Il me reste combien de calories pour ce soir ?', 'nutritionDay'],
    ['Est-ce que je suis en surentraînement ?', 'trainingLoad'],
    ['Comment j’ai dormi cette semaine ?', 'sleepVsReadiness'],
  ])('« %s » → %s', (question, card) => {
    expect(widgetForQuestion(question)).toBe(card);
  });

  // What the owner sent the coach in production (2026-12-05 → 2026-12-20): none calls for a card.
  it.each([
    'Oui',
    'Ajoute « Natation · Tempo fractionné 400m » à mon plan.',
    'Ajoute ça à mon déjeuner du jour',
    'Estime le nb de calories',
    'Non c’est un tiramisu maison',
    'Compte le nb de câbleries',
    'Non mais j’aurai pas le temps tout court de faire du vélo dimanche donc propose-moi quelque chose en adéquation avec mon déplacement',
    'Ok mais on séparé pas le bloc en différentes parties?',
    '',
    '   ',
  ])('« %s » → no card', (message) => {
    expect(widgetForQuestion(message)).toBeNull();
  });
});
