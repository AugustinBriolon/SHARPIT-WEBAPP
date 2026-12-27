/**
 * The search for an athlete's week (ADR-239). The engine used to write one week and keep it, each
 * choice made before the next was known: a long day kept for a sport the trip forbade, a free
 * Thursday left empty beside a week at half its load. It now writes every arrangement worth
 * comparing — which days, which one long, which sport carries the quality — and keeps the best.
 *
 * Pure: arrangements in, costs out. The rules stay the engine's and the Gate's; this only chooses
 * among weeks that already hold them.
 */

/** One way to lay the week: the days trained, the long one, and whose turn the quality is. */
export type Arrangement = {
  /** Offsets of the days trained, in order. */
  days: readonly number[];
  long: number | null;
  turn: number;
};

/** Whole weeks compared at most: past it they are taken at even steps, the same ones every time. */
export const MAX_ARRANGEMENTS = 240;

/** Every way to take `size` items, in order. Small: a week has seven days. */
export function subsets<T>(items: readonly T[], size: number): T[][] {
  if (size === 0) {
    return [[]];
  }
  return items.flatMap((item, index) =>
    subsets(items.slice(index + 1), size - 1).map((rest) => [item, ...rest]),
  );
}

/** Evenly spread, first and last kept: the same draw for the same athlete. */
function thinned<T>(items: readonly T[], most: number): T[] {
  return items.length <= most
    ? [...items]
    : Array.from(
        { length: most },
        (_, i) => items[Math.round((i * (items.length - 1)) / Math.max(1, most - 1))],
      );
}

export function arrangements(space: {
  /** Days that may be trained, and those among them that may hold the long session. */
  open: readonly number[];
  long: readonly number[];
  /** Session counts to try. */
  sizes: readonly number[];
  turns: number;
}): Arrangement[] {
  const share = Math.floor(MAX_ARRANGEMENTS / Math.max(1, space.sizes.length));
  return space.sizes.flatMap((size) => {
    const all = subsets(thinned(space.open, 10), Math.min(size, space.open.length)).flatMap(
      (days) => {
        const longs = days.filter((day) => space.long.includes(day));
        return (longs.length > 0 ? longs : [null]).flatMap((long) =>
          Array.from({ length: space.turns }, (_, turn) => ({ days, long, turn })),
        );
      },
    );
    return thinned(all, share);
  });
}

/** A finished week, as the score reads it. */
export type ScoredSession = {
  offset: number;
  type: string;
  role: string;
  isHard: boolean;
  minutes: number;
  load: number;
  /** What a strength session works. */
  focus: string | null;
  /** Has an hour in the athlete's slots; true when the day sets none. */
  isTimed: boolean;
};

/** What the athlete wants, can and does: everything the score weighs. */
export type WeekWish = {
  days: number;
  targetLoad: number;
  /** Quality sessions the week should hold. */
  hard: number;
  /** Sessions the athlete is used to; one more is a promise they may not keep. */
  rhythm: number;
  /** Share of endurance time per sport the race asks, summing to one; empty without a race. */
  raceShare: Readonly<Record<string, number>>;
  /** The race's sports the athlete can train on a day of this week. */
  raceSports: readonly string[];
  /** The longest useful outing, by sport. */
  longGoal: (sport: string) => number | null;
  /** How surely a session holds on a day, 0 to 1, from what the athlete kept. */
  kept: (offset: number, sport: string) => number;
  /** A day the athlete keeps for long sessions, or for this sport. */
  suits: (offset: number, sport: string, isLong: boolean) => boolean;
  /** Days the athlete gave hours for: an empty one is a time they had kept to train. */
  named: readonly number[];
  /** Offset of the last long outing, before the week; null when none stands out. */
  lastLong: number | null;
  /** Days between two hard sessions, at least. */
  hardGap: number;
  /** Days trained already in the week: what is done or planned beside these sessions. */
  busy: readonly number[];
  /** Hard sessions already in the calendar, by offset, the day before included. */
  hardAround: readonly number[];
  /** `sport:day` of the plan in place: a session does not move for nothing. */
  inPlace: ReadonlySet<string>;
};

/**
 * What each fault costs. The scale is a missed quality session at 3; the order is a coach's: safe
 * spacing, then the work the race asks, then the load, then the athlete's habits and comfort.
 */
export const COST = {
  underLoad: 25,
  overLoad: 25,
  hardMissing: 3,
  hardTooShort: 1.5,
  noLong: 3,
  shortLong: 2,
  raceSportMissing: 4,
  raceBalance: 4,
  hardTooClose: 7,
  hardAfterLong: 6,
  strengthOnEve: 5,
  strengthBeforeLong: 1,
  sameStrength: 8,
  longTooSoon: 5,
  noRestDay: 5,
  longRun: 0.8,
  monotony: 3,
  unlikelyDay: 2.5,
  unsuitedDay: 0.8,
  noHour: 2,
  emptyHours: 0.7,
  overRhythm: 0.9,
  moved: 1.2,
} as const;

/** Days from one long outing to the next, at least: closer, the two weeks' loads pile up. */
const LONG_EVERY = 5;
/** Under this a quality session has no time for its warm-up and its work. */
const HARD_FROM = 45;
/** Days on end without rest before each further one tires. */
const DAYS_ON_END = 4;
/** Foster's monotony past which a week's load stops being absorbed. */
const MONOTONY = 2;

function faultsOfSpacing(week: readonly ScoredSession[], wish: WeekWish): number {
  const hard = week.filter((s) => s.isHard).map((s) => s.offset);
  const long = week.filter((s) => s.role === 'long' && s.minutes >= 75).map((s) => s.offset);
  const isSoon = wish.lastLong !== null && long.some((day) => day - wish.lastLong! < LONG_EVERY);
  let cost = isSoon ? COST.longTooSoon : 0;
  hard.forEach((day, i) => {
    const near = [...hard.slice(i + 1), ...wish.hardAround].some(
      (other) => Math.abs(other - day) < wish.hardGap,
    );
    cost += near ? COST.hardTooClose : 0;
    cost += long.includes(day - 1) ? COST.hardAfterLong : 0;
  });
  for (const s of week.filter((one) => one.type === 'STRENGTH' && one.role === 'strength')) {
    cost += hard.includes(s.offset + 1) ? COST.strengthOnEve : 0;
    cost += long.includes(s.offset + 1) ? COST.strengthBeforeLong : 0;
  }
  const lifts = week.filter((s) => s.role === 'strength').map((s) => s.focus);
  cost += (lifts.length - new Set(lifts).size) * COST.sameStrength;
  return cost;
}

function faultsOfRest(week: readonly ScoredSession[], wish: WeekWish): number {
  const busy = new Set([...week.map((s) => s.offset), ...wish.busy]);
  let cost = wish.days >= 7 && busy.size >= wish.days ? COST.noRestDay : 0;
  let onEnd = 0;
  for (let day = 0; day < wish.days; day += 1) {
    onEnd = busy.has(day) ? onEnd + 1 : 0;
    cost += onEnd > DAYS_ON_END ? COST.longRun : 0;
  }
  if (wish.days === 7 && week.length >= 4) {
    const daily = Array.from({ length: 7 }, (_, day) =>
      week.filter((s) => s.offset === day).reduce((sum, s) => sum + s.load, 0),
    );
    const mean = daily.reduce((a, b) => a + b, 0) / 7;
    const spread = Math.sqrt(daily.reduce((sum, load) => sum + (load - mean) ** 2, 0) / 7);
    cost += spread > 0 ? COST.monotony * Math.max(0, mean / spread - MONOTONY) : 0;
  }
  return cost;
}

function faultsOfWork(week: readonly ScoredSession[], wish: WeekWish): number {
  const endurance = week.filter((s) => s.role !== 'strength' && s.role !== 'mobility');
  const load = week.reduce((sum, s) => sum + s.load, 0);
  const gap = wish.targetLoad > 0 ? (load - wish.targetLoad) / wish.targetLoad : 0;
  let cost = gap < 0 ? -gap * COST.underLoad : gap * COST.overLoad;
  cost += Math.max(0, wish.hard - week.filter((s) => s.isHard).length) * COST.hardMissing;
  cost += week.filter((s) => s.isHard && s.minutes < HARD_FROM).length * COST.hardTooShort;
  const long = week.filter((s) => s.role === 'long');
  if (long.length === 0) {
    cost += endurance.length >= 3 ? COST.noLong : 0;
  } else {
    const goal = wish.longGoal(long[0].type);
    cost += goal ? COST.shortLong * Math.max(0, 1 - long[0].minutes / goal) : 0;
  }
  const total = endurance.reduce((sum, s) => sum + s.minutes, 0);
  if (endurance.length >= wish.raceSports.length) {
    const missing = wish.raceSports.filter((sport) => !endurance.some((s) => s.type === sport));
    cost += missing.length * COST.raceSportMissing;
  }
  if (total > 0) {
    const off = Object.entries(wish.raceShare).reduce((sum, [sport, share]) => {
      const minutes = endurance.filter((s) => s.type === sport).reduce((a, s) => a + s.minutes, 0);
      return sum + Math.abs(minutes / total - share);
    }, 0);
    cost += (off / 2) * COST.raceBalance;
  }
  return cost;
}

function faultsOfLife(week: readonly ScoredSession[], wish: WeekWish): number {
  // A week may hold a long ride and a long run: the longest is the one its day is kept for.
  const longest = Math.max(...week.filter((s) => s.role === 'long').map((s) => s.minutes));
  return (
    week.reduce((cost, s) => {
      const isLong = s.role === 'long' && s.minutes === longest;
      return (
        cost +
        // A key session on a day rarely kept costs the most: it is the one that counts.
        (1 - wish.kept(s.offset, s.type)) * COST.unlikelyDay * (s.isHard || isLong ? 1.3 : 0.7) +
        (wish.suits(s.offset, s.type, isLong) ? 0 : COST.unsuitedDay * (isLong ? 3 : 1)) +
        (s.isTimed ? 0 : COST.noHour)
      );
    }, 0) +
    [...wish.inPlace].filter((held) => !week.some((s) => `${s.type}:${s.offset}` === held)).length *
      COST.moved +
    // Some days named and not others: with hours on every day, a rest day is no fault.
    (wish.named.length <= week.length + wish.busy.length
      ? wish.named.filter((day) => ![...wish.busy, ...week.map((s) => s.offset)].includes(day))
          .length * COST.emptyHours
      : 0) +
    Math.max(0, week.length + wish.busy.length - wish.rhythm) * COST.overRhythm
  );
}

/** What the week leaves to be desired: the lower the better, zero for a week with no fault. */
export function weekCost(week: readonly ScoredSession[], wish: WeekWish): number {
  return (
    faultsOfSpacing(week, wish) +
    faultsOfRest(week, wish) +
    faultsOfWork(week, wish) +
    faultsOfLife(week, wish)
  );
}
