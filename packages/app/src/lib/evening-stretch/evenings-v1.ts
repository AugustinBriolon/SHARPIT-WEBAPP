/**
 * `GET /api/v1/evenings` — a week's stretching evenings as the app draws them (ADR-268). They are
 * beside the plan: no load, nothing to miss. Pure.
 */
import {
  chooseEvenings,
  eveningFocus,
  eveningSession,
  offersFewer,
  type EveningSession,
  type EveningWord,
} from '@sharpit/app/lib/evening-stretch/choose';
import {
  EVENING_FOCUSES,
  eveningRoutine,
  type EveningFocus,
  type EveningMove,
} from '@sharpit/app/lib/evening-stretch/routine';
import {
  EVENING_LATEST_MIN,
  hasEvenings,
  startBeforeBed,
  type EveningSettings,
} from '@sharpit/app/lib/evening-stretch/settings';
import type { CatalogBodyPart } from '@sharpit/app/lib/physical-health/sensitive-zones';
import type { AthleteLocale } from '@sharpit/shared/locale';

export type V1Evening = {
  /** yyyy-MM-dd */
  dayId: string;
  startMin: number;
  minutes: number;
  focus: EveningFocus;
  title: string;
  /** « après ton seuil »; null when the athlete asked for it on a day without endurance. */
  reason: string | null;
  origin: 'AUTO' | 'ATHLETE';
  isDone: boolean;
  moves: EveningMove[];
};

export type V1Evenings = {
  apiVersion: 1;
  settings: {
    isOn: boolean;
    perWeek: number;
    minutes: number;
    /** The hour evenings start at, and whether the athlete set it or it follows their bedtime. */
    startMin: number;
    followsBedtime: boolean;
    mode: EveningSettings['mode'];
    weekdays: number[];
    reminds: boolean;
  };
  evenings: V1Evening[];
  /** Three in a row were left aside: ask whether fewer would do. */
  offersFewer: boolean;
};

const TITLES: Record<AthleteLocale, Record<EveningFocus, string>> = {
  fr: {
    legs: 'Tes jambes, en douceur',
    hips: 'Tes hanches, en douceur',
    back: 'Ton dos, en douceur',
    shoulders: 'Tes épaules, en douceur',
    whole: 'Tout le corps, en douceur',
  },
  en: {
    legs: 'Your legs, gently',
    hips: 'Your hips, gently',
    back: 'Your back, gently',
    shoulders: 'Your shoulders, gently',
    whole: 'Your whole body, gently',
  },
};

const LONG_MINUTES = 80;
type Reason = 'threshold' | 'tempo' | 'intervals' | 'long' | 'RUN' | 'BIKE' | 'SWIM' | 'HIKE';
const REASONS: Record<AthleteLocale, Record<Reason, string>> = {
  fr: {
    threshold: 'après ton seuil',
    tempo: 'après ton tempo',
    intervals: 'après ton fractionné',
    long: 'après ta sortie longue',
    RUN: 'après ta course',
    BIKE: 'après ton vélo',
    SWIM: 'après ta natation',
    HIKE: 'après ta randonnée',
  },
  en: {
    threshold: 'after your threshold work',
    tempo: 'after your tempo',
    intervals: 'after your intervals',
    long: 'after your long outing',
    RUN: 'after your run',
    BIKE: 'after your ride',
    SWIM: 'after your swim',
    HIKE: 'after your hike',
  },
};
const HARD: Record<string, Reason> = {
  THRESHOLD: 'threshold',
  TEMPO: 'tempo',
  VO2MAX: 'intervals',
};

function reasonOf(session: EveningSession | null, locale: AthleteLocale): string | null {
  if (!session) {
    return null;
  }
  const isLong = session.minutes >= LONG_MINUTES && session.type !== 'HIKE';
  const key = HARD[session.intensity ?? ''] ?? (isLong ? 'long' : (session.type as Reason));
  return REASONS[locale][key] ?? null;
}

const asFocus = (stored: string | null | undefined): EveningFocus | null =>
  EVENING_FOCUSES.find((focus) => focus === stored) ?? null;

const AFTER_SESSION_MIN = 45;

export type EveningInputs = {
  settings: EveningSettings;
  /** Practised sports, for evenings never set up. */
  sports: readonly string[];
  sessions: readonly EveningSession[];
  words: readonly EveningWord[];
  /** When each day's last session ends, in minutes after midnight. */
  endsAt: ReadonlyMap<string, number>;
  bedtimeMin: number | null;
  spared: ReadonlySet<CatalogBodyPart>;
  today: string;
  locale: AthleteLocale;
};

function shownEvening(
  { dayId, origin }: { dayId: string; origin: V1Evening['origin'] },
  input: EveningInputs,
): V1Evening {
  const word = input.words.find((one) => one.day === dayId);
  const session = eveningSession(input.sessions, dayId);
  const focus = asFocus(word?.focus) ?? eveningFocus(session);
  const minutes = word?.minutes ?? input.settings.minutes;
  const usual = input.settings.startMin ?? startBeforeBed(input.bedtimeMin);
  const free = Math.ceil(((input.endsAt.get(dayId) ?? 0) + AFTER_SESSION_MIN) / 15) * 15;
  return {
    dayId,
    startMin: word?.startMin ?? Math.min(EVENING_LATEST_MIN, Math.max(usual, free)),
    minutes,
    focus,
    title: TITLES[input.locale][focus],
    reason: reasonOf(session, input.locale),
    origin,
    isDone: word?.status === 'DONE',
    moves: eveningRoutine(focus, minutes, input.spared, input.locale),
  };
}

/** `weeks`: the week shown last, those before it only to know what was left aside. */
export function projectEvenings(
  weeks: readonly (readonly string[])[],
  input: EveningInputs,
): V1Evenings {
  const { settings, today } = input;
  const chosen = weeks.map((days) => chooseEvenings(days, settings, input.sessions, input.words));
  const past = chosen.flat().filter(({ dayId }) => dayId < today);
  const isDone = (dayId: string) =>
    input.words.some((word) => word.day === dayId && word.status === 'DONE');
  return {
    apiVersion: 1,
    settings: {
      isOn: hasEvenings(settings, input.sports),
      perWeek: settings.perWeek,
      minutes: settings.minutes,
      startMin: settings.startMin ?? startBeforeBed(input.bedtimeMin),
      followsBedtime: settings.startMin === null,
      mode: settings.mode,
      weekdays: settings.weekdays,
      reminds: settings.reminds,
    },
    // One gone by and not done is not shown: it was never owed.
    evenings: (chosen.at(-1) ?? [])
      .map((evening) => shownEvening(evening, input))
      .filter((evening) => evening.isDone || evening.dayId >= today),
    offersFewer: offersFewer(
      settings,
      past.map(({ dayId, origin }) => ({ origin, isDone: isDone(dayId) })),
      today,
    ),
  };
}
