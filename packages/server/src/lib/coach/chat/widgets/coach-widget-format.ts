/**
 * What the coach is told of a card the server laid: the card's own figures, in French markdown,
 * so the prose and the card can never differ by a figure (ADR-119).
 */
import type { CoachDataCard } from '@sharpit/app/lib/coach/chat/cards/coach-data-cards';

type CardOf<K extends CoachDataCard['kind']> = Extract<CoachDataCard, { kind: K }>;
type Intake = CardOf<'nutritionDay'>['calories'];

const TRAINING_FRAME = '_Cadre entraînement SharpIt — pas un diagnostic médical._';

function intakeLine(label: string, unit: string, line: Intake): string {
  if (line.goal === null) {
    return `- **${label}** : ${line.consumed} ${unit} (pas d'objectif fixé).`;
  }
  const left = line.goal - line.consumed;
  const rest = left >= 0 ? `reste ${left} ${unit}` : `${-left} ${unit} au-dessus`;
  return `- **${label}** : ${line.consumed} / ${line.goal} ${unit} (${rest}).`;
}

export function formatNutritionDayMarkdown(card: CardOf<'nutritionDay'>): string {
  return [
    `## Nutrition du ${card.trainingDayId} (journal à cet instant)`,
    '',
    intakeLine('Énergie', 'kcal', card.calories),
    intakeLine('Protéines', 'g', card.protein),
    intakeLine('Glucides', 'g', card.carbohydrates),
    intakeLine('Lipides', 'g', card.fat),
  ].join('\n');
}

const signed = (value: number) => (value > 0 ? `+${value}` : `${value}`);

export function formatTrainingLoadMarkdown(card: CardOf<'trainingLoad'>): string {
  const series = card.formSeries;
  const weekAgo = series.length > 7 ? series[series.length - 8] : undefined;
  return [
    `## Charge d'entraînement au ${card.trainingDayId}`,
    '',
    `- **Forme (CTL)** : ${card.fitness}`,
    `- **Fatigue (ATL)** : ${card.fatigue}`,
    `- **Fraîcheur (TSB)** : ${signed(card.form)}${weekAgo === undefined ? '' : ` (il y a 7 jours : ${signed(weekAgo)})`}`,
    ...(series.length > 0
      ? [
          `- Fraîcheur sur ${series.length} jours : de ${signed(Math.min(...series))} à ${signed(Math.max(...series))}.`,
        ]
      : []),
    ...(card.calibrating
      ? ['- Courbe en calibration : trop peu de jours de charge pour s’y fier encore.']
      : []),
    '',
    TRAINING_FRAME,
  ].join('\n');
}

export function formatWeekAheadMarkdown(card: CardOf<'weekAhead'>): string {
  const lines = card.days.map((day) => {
    if (day.sessions.length === 0) {
      return `- ${day.trainingDayId} : rien de prévu`;
    }
    const sessions = day.sessions.map((session) => {
      const duration = session.durationMin === null ? '' : ` ${session.durationMin} min`;
      const intensity = session.intensity ? ` ${session.intensity}` : '';
      const done = session.completed ? ' (faite)' : '';
      return `${session.title ?? session.type} [${session.type}${intensity}${duration}]${done}`;
    });
    return `- ${day.trainingDayId} : ${sessions.join(' ; ')}`;
  });
  return ['## Les 7 prochains jours du plan', '', ...lines].join('\n');
}
