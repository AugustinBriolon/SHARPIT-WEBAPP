/**
 * Which evenings of a week hold stretches (ADR-268). The ones the athlete asked for first; then,
 * when they leave it to SharpIt, the evenings after the week's hardest or longest endurance, never
 * two in a row. Derived from the week each time: a session moved takes its evening with it, one
 * cancelled lets it go. Pure.
 */
import type { EveningFocus } from '@sharpit/app/lib/evening-stretch/routine';
import type { EveningSettings } from '@sharpit/app/lib/evening-stretch/settings';

export type EveningSession = {
  /** yyyy-MM-dd */
  dayId: string;
  type: string;
  /** Null on an activity nobody planned. */
  intensity: string | null;
  minutes: number;
};

/** What the athlete, or the coach for them, said of one evening. */
export type EveningWord = {
  day: string;
  status: 'PLANNED' | 'DONE' | 'REMOVED';
  startMin: number | null;
  minutes: number | null;
  focus: string | null;
};

const EFFORT: Record<string, number> = {
  RECOVERY: 0.5,
  ENDURANCE: 1,
  TEMPO: 2.5,
  THRESHOLD: 3,
  VO2MAX: 3,
  RACE: 3,
};
const SPORT_FOCUS: Record<string, EveningFocus> = {
  RUN: 'legs',
  HIKE: 'legs',
  BIKE: 'hips',
  SWIM: 'shoulders',
};

const weight = ({ intensity, minutes }: EveningSession) =>
  (EFFORT[intensity ?? ''] ?? 1) + minutes / 60;

/** The endurance session an evening answers to: the day's hardest or longest; null without one. */
export function eveningSession(
  sessions: readonly EveningSession[],
  dayId: string,
): EveningSession | null {
  const own = sessions.filter((one) => one.dayId === dayId && one.type in SPORT_FOCUS);
  return own.reduce<EveningSession | null>(
    (best, one) => (best && weight(best) >= weight(one) ? best : one),
    null,
  );
}

export function eveningFocus(session: EveningSession | null): EveningFocus {
  return (session && SPORT_FOCUS[session.type]) ?? 'whole';
}

const weekdayOf = (dayId: string) => new Date(`${dayId}T00:00:00Z`).getUTCDay();

type Pick = { days: readonly number[]; worth: number };

/** The best set of evenings apart from one another and from those taken: as many as asked, first. */
function bestApart(
  worths: readonly (number | null)[],
  taken: ReadonlySet<number>,
  most: number,
): readonly number[] {
  const near = (index: number, days: readonly number[]) =>
    days.includes(index - 1) || taken.has(index - 1) || taken.has(index + 1);
  const grow = (index: number, pick: Pick): Pick => {
    if (index >= worths.length) {
      return pick;
    }
    const without = grow(index + 1, pick);
    const worth = worths[index];
    if (worth === null || worth === undefined) {
      return without;
    }
    if (pick.days.length >= most || taken.has(index) || near(index, pick.days)) {
      return without;
    }
    const held = grow(index + 1, { days: [...pick.days, index], worth: pick.worth + worth });
    const more = held.days.length - without.days.length;
    return more > 0 || (more === 0 && held.worth >= without.worth) ? held : without;
  };
  return grow(0, { days: [], worth: 0 }).days;
}

export type ChosenEvening = { dayId: string; origin: 'AUTO' | 'ATHLETE' };

/** `days`: the week's seven, in order. */
export function chooseEvenings(
  days: readonly string[],
  settings: EveningSettings,
  sessions: readonly EveningSession[],
  words: readonly EveningWord[],
): ChosenEvening[] {
  const said = new Map(words.map((word) => [word.day, word.status]));
  const isKept = (dayId: string) =>
    settings.weekdays.includes(weekdayOf(dayId)) && dayId >= settings.since;
  const asked = new Set(
    days.flatMap((dayId, index) => {
      const status = said.get(dayId);
      return status !== 'REMOVED' && (status || isKept(dayId)) ? [index] : [];
    }),
  );
  const worths = days.map((dayId) => {
    const session = dayId >= settings.since ? eveningSession(sessions, dayId) : null;
    return session && said.get(dayId) !== 'REMOVED' ? weight(session) : null;
  });
  const left = settings.mode === 'AUTO' ? Math.max(0, settings.perWeek - asked.size) : 0;
  const chosen = new Set(bestApart(worths, asked, left));
  return days.flatMap((dayId, index): ChosenEvening[] => {
    if (asked.has(index)) {
      return [{ dayId, origin: 'ATHLETE' }];
    }
    return chosen.has(index) ? [{ dayId, origin: 'AUTO' }] : [];
  });
}

/** Evenings SharpIt chose and the athlete let go, in a row, before fewer are offered. */
export const LEFT_ASIDE = 3;
const ASK_AGAIN_DAYS = 21;
const DAY_MS = 86_400_000;

/** `past`: the evenings before today, oldest first. Nothing is called missed: it is only asked. */
export function offersFewer(
  settings: EveningSettings,
  past: readonly { origin: 'AUTO' | 'ATHLETE'; isDone: boolean }[],
  today: string,
): boolean {
  const asked = settings.fewerAskedOn;
  if (asked && Date.parse(today) - Date.parse(asked) < ASK_AGAIN_DAYS * DAY_MS) {
    return false;
  }
  const last = past.slice(-LEFT_ASIDE);
  return (
    settings.mode === 'AUTO' &&
    settings.perWeek > 0 &&
    last.length === LEFT_ASIDE &&
    last.every(({ origin, isDone }) => origin === 'AUTO' && !isDone)
  );
}
