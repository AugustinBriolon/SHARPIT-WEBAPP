import type { CoachContextSection } from '@sharpit/server/lib/coach/context/coach-context';
import { COACH_REASONING_LEVEL } from '@sharpit/server/lib/ai';

/**
 * What a coach request is about, and so what it needs: which parts of the athlete context,
 * whether the calendar is read, which tools the model may call, how much it thinks first.
 *
 * Every request used to ship the whole context, the agenda and all nine tool schemas (~6 000
 * tokens) whatever the question, and to reason before its first word. A question about last
 * night's sleep needs none of the agenda. The classification is deliberately cautious: when in
 * doubt it answers `general`, which keeps the whole context and every tool — only the agenda,
 * which a tool can still fetch, is left out. Pure: no clock, no database.
 */
export type CoachIntent = 'planning' | 'session' | 'nutrition' | 'recovery' | 'general';

export type CoachToolName =
  | 'listPlannedSessions'
  | 'getScenarioProjection'
  | 'getCalendarAvailability'
  | 'explainDayScores'
  | 'compareSleepVsReadiness'
  | 'explainTargetBand'
  | 'createPlannedSession'
  | 'createBrickSession'
  | 'updatePlannedSession'
  | 'deletePlannedSession'
  | 'setTravelContext'
  | 'setTrainingConstraint'
  | 'proposePlaybookAction'
  | 'logFoods'
  | 'listCoachMemory'
  | 'upsertCoachMemoryNote'
  | 'archiveCoachMemoryNote'
  | 'presentWorkout'
  | 'suggestFollowUps'
  | 'askQuestions'
  | 'setMorningLength'
  | 'setEveningStretch';

export type CoachRequestScope = {
  intent: CoachIntent;
  /** Null: the whole context. */
  sections: ReadonlySet<CoachContextSection> | null;
  /** Read the next days' calendar into the prompt (an external call). */
  readsAgenda: boolean;
  /** Null: every tool. */
  tools: readonly CoachToolName[] | null;
  reasoning: (typeof COACH_REASONING_LEVEL)['conversational' | 'answer'];
};

/** Always sent: who the athlete is, where they stand today, what they aim for, what hurts. */
const CORE: readonly CoachContextSection[] = [
  'note',
  'durableMemory',
  'thresholds',
  'sports',
  'pmc',
  'decision',
  'health',
  'goals',
  'physical',
  'healthGrounds',
  'activityStatus',
];

const READ_ONLY_TOOLS: readonly CoachToolName[] = [
  'listPlannedSessions',
  'getScenarioProjection',
  'explainDayScores',
  'compareSleepVsReadiness',
  'explainTargetBand',
  'listCoachMemory',
  'suggestFollowUps',
  'askQuestions',
];

const SCOPES: Record<CoachIntent, Omit<CoachRequestScope, 'intent'>> = {
  planning: {
    sections: null,
    readsAgenda: true,
    tools: null,
    reasoning: COACH_REASONING_LEVEL.conversational,
  },
  general: {
    sections: null,
    readsAgenda: false,
    tools: null,
    reasoning: COACH_REASONING_LEVEL.answer,
  },
  session: {
    sections: new Set([
      ...CORE,
      'equipment',
      'fatigue',
      'adaptation',
      'environment',
      'recent',
      'realized',
      'upcoming',
    ]),
    readsAgenda: false,
    tools: [...READ_ONLY_TOOLS, 'presentWorkout'],
    reasoning: COACH_REASONING_LEVEL.answer,
  },
  nutrition: {
    sections: new Set([...CORE, 'nutrition', 'fatigue', 'recent', 'upcoming']),
    readsAgenda: false,
    tools: [...READ_ONLY_TOOLS, 'logFoods'],
    reasoning: COACH_REASONING_LEVEL.answer,
  },
  recovery: {
    sections: new Set([
      ...CORE,
      'equipment',
      'fatigue',
      'adaptation',
      'recent',
      'realized',
      'upcoming',
    ]),
    readsAgenda: false,
    tools: [
      ...READ_ONLY_TOOLS,
      'presentWorkout',
      'setTrainingConstraint',
      'proposePlaybookAction',
      'upsertCoachMemoryNote',
      'setEveningStretch',
    ],
    reasoning: COACH_REASONING_LEVEL.answer,
  },
};

/** Word stems, matched on the question without accents. Checked in this order. */
const KEYWORDS: ReadonlyArray<[CoachIntent, readonly string[]]> = [
  [
    'planning',
    [
      'planifi',
      'programm',
      'etire',
      'plan ',
      'planning',
      'semaine prochaine',
      'deplace',
      'decale',
      'reporte',
      'ajoute',
      'rajoute',
      'cree',
      'creer',
      'supprime',
      'annule',
      'remplace',
      'modifie',
      'revois',
      'adapte',
      'enleve',
      'retire',
      'echange',
      'alternative',
      'exercices de ma seance',
      'change ma',
      'change la',
      'cale',
      'mets ',
      'mettre',
      'organise',
      'calendrier',
      'agenda',
      'creneau',
      'dispo',
      'voyage',
      'vacances',
      'deplacement',
      'envoie',
      'montre',
    ],
  ],
  [
    'nutrition',
    [
      'mang',
      'nutrition',
      'calori',
      'kcal',
      'protein',
      'glucide',
      'lipide',
      'repas',
      'regime',
      'aliment',
      'hydrat',
      'carburant',
      'poids',
      'petit-dej',
      'diner',
      'dejeuner',
      'collation',
      'dessert',
      'assiette',
      'gateau',
      'gouter',
      'encas',
    ],
  ],
  [
    'recovery',
    [
      'sommeil',
      'dormi',
      'dors',
      'nuit',
      'recup',
      'fatigu',
      'hrv',
      'vfc',
      'repos',
      'courbatu',
      'stress',
      'forme du jour',
      'frais',
      'epuis',
      'douleur',
      'blessure',
      'blessé',
      'blesse',
      'absence',
      'manque',
      'pause',
      'reprise',
      'tendinite',
      'inflammation',
    ],
  ],
  [
    'session',
    [
      'analys',
      'seance d',
      'ma sortie',
      'mon footing',
      'ma course',
      'activite',
      'allure',
      'watts',
      'puissance',
      'frequence cardiaque',
      'cadence',
      'fractionne',
      'comment s est passe',
      "comment s'est passe",
      'bien couru',
      'record',
    ],
  ],
];

/** Words that keep a sentence with a meal word on the calendar (« ajoute une séance avant le déjeuner »). */
const SPEAKS_OF_TRAINING =
  /seance|entrainement|course|footing|sortie|velo|natation|nage|muscu|fractionne|brick|repos/;

/** The screen a conversation was opened from says more than any keyword. */
const DISCUSS_INTENTS: Partial<Record<string, CoachIntent>> = {
  today: 'general',
  'morning-brief': 'general',
  planning: 'planning',
  'planned-session': 'planning',
  activity: 'session',
  record: 'session',
  'physical-condition': 'recovery',
  'journal-analyses': 'recovery',
  nutrition: 'nutrition',
};

export function normalizeCoachText(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/’/g, "'");
}

const speaksOfFood = (text: string) =>
  KEYWORDS.some(
    ([intent, stems]) => intent === 'nutrition' && stems.some((stem) => text.includes(stem)),
  );

/** A planning word's intent: a photo speaks of the picture, a meal word of the food log. */
function plannedIntent(
  text: string,
  hasPhoto: boolean | undefined,
  byScreen: CoachIntent | undefined,
): CoachIntent {
  if (hasPhoto) {
    return speaksOfFood(text) || byScreen === 'nutrition' ? 'nutrition' : 'general';
  }
  // « Ajoute ça à mon déjeuner » adds to the food log, not the calendar: read as planning it
  // carried the agenda and every tool, 20 k tokens for one logFoods (prod, 2026-12-20).
  return speaksOfFood(text) && !SPEAKS_OF_TRAINING.test(text) ? 'nutrition' : 'planning';
}

export function classifyCoachIntent(input: {
  lastUserText: string;
  discussKind?: string | null;
  /** The conversation already proposed calendar changes: a follow-up stays in planning. */
  isPlanningThread?: boolean;
  /** The coach's last answer was a meal card: a follow-up without words of its own is about it. */
  isMealThread?: boolean;
  /**
   * The question carries a photo: « ajoute ce repas », « sur ma montre » speak of the picture, not
   * of the calendar. A planning word then opens no agenda read, and keeps a scope with the tool
   * the photo may call for (`logFoods`, `createPlannedSession`).
   */
  hasPhoto?: boolean;
}): CoachIntent {
  const text = normalizeCoachText(input.lastUserText);
  const matches = ([, stems]: (typeof KEYWORDS)[number]) =>
    stems.some((stem) => text.includes(stem));
  const byWords = KEYWORDS.find(matches)?.[0];
  const byScreen = input.discussKind ? DISCUSS_INTENTS[input.discussKind] : undefined;
  if (input.isPlanningThread || byScreen === 'planning') {
    return 'planning';
  }
  const planned = byWords === 'planning' ? plannedIntent(text, input.hasPhoto, byScreen) : null;
  if (planned) {
    return planned;
  }
  // « Non, c'est un tiramisu maison » after a meal card got the day's fatigue (prod, 2026-12-20).
  if (input.isMealThread && !byWords && !byScreen) {
    return 'nutrition';
  }
  return byScreen ?? byWords ?? 'general';
}

/**
 * The same turn without one tool — a part the athlete hid (Pages et widgets). A turn open to every
 * tool is narrowed to `allTools` minus that one.
 */
export function withoutTool(
  scope: CoachRequestScope,
  tool: CoachToolName,
  allTools: readonly CoachToolName[],
): CoachRequestScope {
  return { ...scope, tools: (scope.tools ?? allTools).filter((name) => name !== tool) };
}

export function coachRequestScope(intent: CoachIntent): CoachRequestScope {
  return { intent, ...SCOPES[intent] };
}

const CALENDAR_TOOL_PARTS = new Set([
  'tool-createPlannedSession',
  'tool-createBrickSession',
  'tool-updatePlannedSession',
  'tool-deletePlannedSession',
  'tool-setTravelContext',
]);

type LooseMessage = { role?: unknown; parts?: unknown };
type LoosePart = { type?: unknown; text?: unknown };

function partsOf(message: unknown): LoosePart[] {
  const parts = (message as LooseMessage | null)?.parts;
  return Array.isArray(parts) ? (parts as LoosePart[]) : [];
}

/** The athlete's latest question, as plain text. */
export function lastUserText(messages: unknown): string {
  if (!Array.isArray(messages)) {
    return '';
  }
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if ((messages[index] as LooseMessage | null)?.role === 'user') {
      return partsOf(messages[index])
        .filter((part) => part.type === 'text' && typeof part.text === 'string')
        .map((part) => part.text as string)
        .join('\n');
    }
  }
  return '';
}

/** Whether the coach proposed calendar changes in the last few turns. */
export function isPlanningThread(messages: unknown, lookback = 4): boolean {
  if (!Array.isArray(messages)) {
    return false;
  }
  return messages
    .slice(-lookback)
    .some((message) => partsOf(message).some((part) => CALENDAR_TOOL_PARTS.has(String(part.type))));
}
