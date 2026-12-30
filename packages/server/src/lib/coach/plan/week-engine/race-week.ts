import type { EnduranceType } from './session-library';

/**
 * The days before the season's race, from a fixed pattern and not from the search (ADR-250). A week
 * sized by its load left sports of the race out of it: of 144 simulated triathlon seasons, 65 had no
 * swim in race week. Here each sport of the race has its reminder first, whatever the load says.
 */
export type Reminder = {
  /** Race day less this many days. */
  before: number;
  minutes: number;
  /** Short repeats at the race's effort inside an easy session; null for an easy one. */
  touches: { times: number; work: number; rest: number } | null;
};

export type RaceWeekSession =
  | ({ offset: number; type: EnduranceType } & Omit<Reminder, 'before'> & { offTheBike?: boolean })
  | { offset: number; type: 'MOBILITY' };

/** A day of the window before the race, and what may be done on it. */
export type RaceWeekDay = {
  offset: number;
  before: number;
  sports: readonly EnduranceType[];
  mobility: boolean;
};

/** Three days out is the last one with any effort in it. */
const LAST_TOUCH = 3;
const REST_BEFORE = 2;

const SEVERAL: Record<EnduranceType, Reminder> = {
  BIKE: { before: 5, minutes: 50, touches: { times: 3, work: 3, rest: 3 } },
  SWIM: { before: 4, minutes: 30, touches: { times: 6, work: 1, rest: 0.5 } },
  RUN: { before: 3, minutes: 30, touches: { times: 3, work: 2, rest: 2 } },
};
const ALONE: Record<EnduranceType, readonly Reminder[]> = {
  RUN: [
    { before: 5, minutes: 40, touches: { times: 3, work: 3, rest: 2 } },
    { before: 3, minutes: 30, touches: { times: 3, work: 2, rest: 2 } },
    { before: 1, minutes: 20, touches: null },
  ],
  BIKE: [
    { before: 5, minutes: 60, touches: { times: 3, work: 3, rest: 3 } },
    { before: 3, minutes: 45, touches: { times: 3, work: 2, rest: 2 } },
    { before: 1, minutes: 30, touches: null },
  ],
  SWIM: [
    { before: 5, minutes: 40, touches: { times: 8, work: 1, rest: 0.5 } },
    { before: 3, minutes: 30, touches: { times: 6, work: 1, rest: 0.5 } },
    { before: 1, minutes: 20, touches: null },
  ],
};
const EVE = { bike: 15, run: 10 };

/** The free day nearest the one wanted; the rest day two days out is taken last. */
function nearest(days: readonly RaceWeekDay[], before: number): RaceWeekDay | undefined {
  const away = (day: RaceWeekDay) =>
    Math.abs(day.before - before) + (day.before === REST_BEFORE && before !== REST_BEFORE ? 10 : 0);
  return [...days].sort((a, b) => away(a) - away(b) || b.before - a.before)[0];
}

export function raceWeek(input: {
  days: readonly RaceWeekDay[];
  raceSports: readonly EnduranceType[];
  /** Sports the days before the race already hold. */
  held: readonly EnduranceType[];
  /** Sessions the athlete's rhythm takes; every sport of the race has its own all the same. */
  sessions: number;
  /** An adjustment cannot write two linked legs: it leaves the eve as it finds it. */
  bricks: boolean;
}): RaceWeekSession[] {
  const { raceSports, held, sessions, bricks } = input;
  const free = [...input.days];
  const written: RaceWeekSession[] = [];
  const place = (type: EnduranceType, reminder: Reminder) => {
    const day = nearest(
      free.filter(({ sports }) => sports.includes(type)),
      reminder.before,
    );
    if (!day) {
      return;
    }
    free.splice(free.indexOf(day), 1);
    const isLate = day.before < LAST_TOUCH;
    written.push({
      offset: day.offset,
      type,
      minutes: isLate ? Math.min(reminder.minutes, 20) : reminder.minutes,
      touches: isLate ? null : reminder.touches,
    });
  };

  const [only] = raceSports;
  if (raceSports.length === 1 && only) {
    ALONE[only].slice(0, Math.max(1, sessions)).forEach((reminder) => place(only, reminder));
  } else {
    const missing = raceSports.filter((sport) => !held.includes(sport));
    // The sport with the fewest days to be done on is placed first: a pool is not open every day.
    const room = (sport: EnduranceType) => free.filter((day) => day.sports.includes(sport)).length;
    [...missing]
      .sort((a, b) => room(a) - room(b) || SEVERAL[b].before - SEVERAL[a].before)
      .forEach((sport) => place(sport, SEVERAL[sport]));
    const eve = free.find((day) => day.before === 1);
    if (eve && bricks && written.length < sessions) {
      free.splice(free.indexOf(eve), 1);
      written.push(...eveOf(eve, raceSports));
    }
  }
  const early = free.find((day) => day.mobility && day.before > LAST_TOUCH);
  if (early && written.filter((s) => !('offTheBike' in s)).length < sessions) {
    written.push({ offset: early.offset, type: 'MOBILITY' });
  }
  return written.sort((a, b) => a.offset - b.offset);
}

/** The eve: the legs turned over, never tired. */
function eveOf(day: RaceWeekDay, raceSports: readonly EnduranceType[]): RaceWeekSession[] {
  const has = (type: EnduranceType) => raceSports.includes(type) && day.sports.includes(type);
  const easy = (type: EnduranceType, minutes: number) => ({
    offset: day.offset,
    type,
    minutes,
    touches: null,
  });
  if (has('BIKE') && has('RUN')) {
    return [easy('BIKE', EVE.bike), { ...easy('RUN', EVE.run), offTheBike: true }];
  }
  const [type] = (['BIKE', 'RUN', 'SWIM'] as const).filter(has);
  return type ? [easy(type, 20)] : [];
}
