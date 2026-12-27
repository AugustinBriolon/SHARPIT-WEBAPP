/**
 * What an athlete's week leaves to be desired (ADR-239, ADR-240). The solver asks it of every week
 * worth asking, and keeps the cheapest.
 *
 * Pure: weeks in, costs out. The rules stay the engine's and the Gate's; this only chooses among
 * weeks that already hold them.
 */

import { longShareCap } from './session-library';

/** Every way to take `size` items, in order. Small: a week has seven days. */
export function subsets<T>(items: readonly T[], size: number): T[][] {
  if (size === 0) {
    return [[]];
  }
  return items.flatMap((item, index) =>
    subsets(items.slice(index + 1), size - 1).map((rest) => [item, ...rest]),
  );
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
  /** Share of the endurance sessions each sport takes, from the history and the race. */
  share: Readonly<Record<string, number>>;
  /** How well a sport carries the quality this week, 0 to 1. */
  carries: (sport: string) => number;
  /** The sport of the long outing; null when no day holds one. */
  longSport: string | null;
  /** Days that follow a long outing already planned. */
  tired: readonly number[];
  /** How rough the sky is for a sport on a day, 0 to 1. */
  rough: (offset: number, sport: string) => number;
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
 * What each fault costs. The scale is a missed quality session at 12; the order is a coach's: safe
 * spacing, then the work the race asks, then the load, then the athlete's habits and comfort.
 */
export const COST = {
  underLoad: 35,
  overLoad: 35,
  hardMissing: 12,
  hardTooShort: 1.5,
  noLong: 10,
  shortLong: 2,
  notTheLongest: 6,
  raceSportMissing: 8,
  sportLeft: 5,
  offRace: 16,
  raceBalance: 4,
  hardTooClose: 14,
  hardAfterLong: 9,
  strengthOnEve: 9,
  strengthBeforeLong: 1,
  strengthClose: 1,
  sameHardSport: 4,
  hardOnEve: 1,
  hardSport: 1.5,
  longSport: 3,
  sportShare: 3,
  roughDay: 2,
  sameStrength: 14,
  longTooSoon: 5,
  noRestDay: 5,
  longRun: 0.8,
  monotony: 3,
  unlikelyDay: 5,
  unsuitedDay: 0.8,
  noHour: 2,
  emptyHours: 0.7,
  overRhythm: 0.9,
  moved: 0.6,
} as const;

/** Days from one long outing to the next, at least: closer, the two weeks' loads pile up. */
const LONG_EVERY = 5;
/** Minutes from which an easy outing is still in the legs the next day. */
const TIRES_FROM = 75;
/** Times the mean of the other easy outings a long one lasts, to be one. */
const CLEARLY_LONG = 1.3;
/** Share of the sessions from which a sport is one of the athlete's own. */
const OWN_SPORT = 0.15;
/** Share of the endurance time a race of one sport takes, at least. */
const RACE_HALF = 0.5;
/** Under this a quality session has no time for its warm-up and its work. */
const HARD_FROM = 45;
/** Days on end without rest before each further one tires. */
const DAYS_ON_END = 4;
/** Foster's monotony past which a week's load stops being absorbed. */
const MONOTONY = 2;

const MOVING = new Set(['RUN', 'BIKE', 'SWIM']);

type Placed = Pick<ScoredSession, 'offset' | 'type' | 'role' | 'isHard'>;

const isNear = (day: number, others: readonly number[], gap: number) =>
  others.some((other) => Math.abs(other - day) < gap);

const dayCosts = new WeakMap<WeekWish, Map<string, number>>();

/** What a session costs on its day, whatever the rest of the week holds: worked out once. */
export function costOfDay(s: Placed, isLong: boolean, wish: WeekWish): number {
  const known = dayCosts.get(wish) ?? new Map<string, number>();
  dayCosts.set(wish, known);
  const key = `${s.offset}${s.type}${s.role}${s.isHard}${isLong}`;
  const cost = known.get(key) ?? dayCost(s, isLong, wish);
  known.set(key, cost);
  return cost;
}

function dayCost(s: Placed, isLong: boolean, wish: WeekWish): number {
  const isKey = s.isHard || isLong;
  let cost = (1 - wish.kept(s.offset, s.type)) * COST.unlikelyDay * (isKey ? 1.3 : 0.7);
  cost += wish.suits(s.offset, s.type, isLong) ? 0 : COST.unsuitedDay * (isLong ? 3 : 1);
  cost += wish.rough(s.offset, s.type) * COST.roughDay * (isKey ? 1 : 0.5);
  if (s.isHard) {
    cost += isNear(s.offset, wish.hardAround, wish.hardGap) ? COST.hardTooClose : 0;
    cost += wish.tired.includes(s.offset) ? COST.hardAfterLong : 0;
    cost += (1 - wish.carries(s.type)) * COST.hardSport;
  }
  if (s.role === 'long') {
    const sport = isLong ? wish.longSport : null;
    cost += sport && sport !== s.type ? COST.longSport : 0;
  }
  return cost;
}

/** What a session costs for those laid before it, in order. */
export function costBeside(s: Placed, before: readonly Placed[], wish: WeekWish): number {
  let cost = 0;
  if (s.isHard) {
    const last = before.findLast((other) => other.isHard);
    if (last) {
      const isCounted = isNear(last.offset, wish.hardAround, wish.hardGap);
      cost += !isCounted && s.offset - last.offset < wish.hardGap ? COST.hardTooClose : 0;
      cost += last.type === s.type && wish.raceSports.length > 1 ? COST.sameHardSport : 0;
    }
  }
  const eve = before.at(-1);
  cost += s.role === 'long' && eve?.isHard && eve.offset === s.offset - 1 ? COST.hardOnEve : 0;
  for (const other of before) {
    if (other.role === 'strength' && other.offset === s.offset - 1) {
      cost += s.isHard ? COST.strengthOnEve : 0;
      cost += s.role === 'strength' ? COST.strengthClose : 0;
    }
  }
  return cost;
}

function faultsOfSpacing(week: readonly ScoredSession[], wish: WeekWish): number {
  let cost = 0;
  let isSoon = false;
  for (const s of week) {
    // An easy ride of two hours tires as the long one does, whatever it is called.
    if (MOVING.has(s.type) && !s.isHard && s.minutes >= TIRES_FROM) {
      isSoon ||= wish.lastLong !== null && s.offset - wish.lastLong < LONG_EVERY;
      for (const other of week) {
        cost += other.isHard && other.offset === s.offset + 1 ? COST.hardAfterLong : 0;
        cost +=
          other.role === 'strength' && other.offset === s.offset - 1 ? COST.strengthBeforeLong : 0;
      }
    }
    if (s.role === 'strength') {
      const twin = week.find((other) => other.role === 'strength' && other.focus === s.focus);
      cost += twin !== s ? COST.sameStrength : 0;
    }
  }
  return cost + (isSoon ? COST.longTooSoon : 0);
}

/** What the days trained cost, the athlete's own sessions among them: no rest, or too long a run. */
export function costOfRest(offsets: readonly number[], wish: WeekWish): number {
  let cost = 0;
  let onEnd = 0;
  let trained = 0;
  for (let day = 0; day < wish.days; day += 1) {
    const isBusy = offsets.includes(day) || wish.busy.includes(day);
    onEnd = isBusy ? onEnd + 1 : 0;
    trained += Number(isBusy);
    cost += onEnd > DAYS_ON_END ? COST.longRun : 0;
  }
  return cost + (wish.days >= 7 && trained >= wish.days ? COST.noRestDay : 0);
}

/** Days all alike tire more than the same load in waves (Foster's monotony). */
function faultOfMonotony(week: readonly ScoredSession[], load: number, wish: WeekWish): number {
  if (wish.days !== 7 || week.length < 4) {
    return 0;
  }
  const daily = [0, 0, 0, 0, 0, 0, 0];
  for (const s of week) {
    daily[s.offset] += s.load;
  }
  let squares = 0;
  for (const day of daily) {
    squares += (day - load / 7) ** 2;
  }
  const spread = Math.sqrt(squares / 7);
  return spread > 0 ? COST.monotony * Math.max(0, load / 7 / spread - MONOTONY) : 0;
}

/** What the week's make-up costs, whatever its days: what is not in it, and its balance of sports. */
export function costOfMix(week: readonly Placed[], wish: WeekWish): number {
  let endurance = 0;
  let hard = 0;
  let hasLong = false;
  for (const s of week) {
    endurance += Number(MOVING.has(s.type));
    hard += Number(s.isHard);
    hasLong ||= s.role === 'long';
  }
  let cost = Math.max(0, wish.hard - hard) * COST.hardMissing;
  cost += endurance >= 3 && !hasLong ? COST.noLong : 0;
  if (endurance >= wish.raceSports.length) {
    for (const sport of wish.raceSports) {
      cost += week.some((s) => s.type === sport) ? 0 : COST.raceSportMissing;
    }
  }
  if (endurance > 1) {
    for (const sport in wish.share) {
      let count = 0;
      for (const s of week) {
        count += Number(s.type === sport);
      }
      cost += (Math.abs(count / endurance - wish.share[sport]) / 2) * COST.sportShare;
      const isLeft = count === 0 && wish.share[sport] >= OWN_SPORT && endurance >= 4;
      cost += isLeft ? COST.sportLeft : 0;
    }
  }
  return cost + Math.max(0, week.length + wish.busy.length - wish.rhythm) * COST.overRhythm;
}

/** Minutes of the endurance sessions of a sport; of them all without one. */
function minutesOf(week: readonly ScoredSession[], sport?: string): number {
  let sum = 0;
  for (const s of week) {
    sum += (sport ? s.type === sport : MOVING.has(s.type)) ? s.minutes : 0;
  }
  return sum;
}

/** What the lengths and the load cost: the same whichever days they fall on, one session a day. */
export function costOfWork(week: readonly ScoredSession[], wish: WeekWish): number {
  let load = 0;
  let cost = 0;
  let endurance = 0;
  let others = 0;
  let otherMinutes = 0;
  const long = week.find((s) => s.role === 'long');
  for (const s of week) {
    load += s.load;
    cost += s.isHard && s.minutes < HARD_FROM ? COST.hardTooShort : 0;
    if (MOVING.has(s.type)) {
      endurance += 1;
      others += Number(!s.isHard && s !== long);
      otherMinutes += !s.isHard && s !== long ? s.minutes : 0;
    }
  }
  const gap = wish.targetLoad > 0 ? (load - wish.targetLoad) / wish.targetLoad : 0;
  cost += gap < 0 ? -gap * COST.underLoad : gap * COST.overLoad;
  cost += faultOfMonotony(week, load, wish);
  const total = minutesOf(week);
  if (long) {
    const goal = wish.longGoal(long.type);
    cost += goal ? COST.shortLong * Math.max(0, 1 - long.minutes / goal) : 0;
    const mean = otherMinutes / Math.max(1, others);
    const short = others > 0 ? CLEARLY_LONG - long.minutes / Math.max(1, mean) : 0;
    cost += short > 0 ? COST.notTheLongest * (1 + short) : 0;
    const most = longShareCap(endurance) * total + 5;
    cost += endurance >= 3 && long.minutes > most ? COST.notTheLongest : 0;
  }
  if (total > 0) {
    if (wish.raceSports.length === 1) {
      const share = minutesOf(week, wish.raceSports[0]) / total;
      cost += Math.max(0, RACE_HALF - share) * COST.offRace;
    }
    for (const sport in wish.raceShare) {
      const off = Math.abs(minutesOf(week, sport) / total - wish.raceShare[sport]);
      cost += (off / 2) * COST.raceBalance;
    }
  }
  return cost;
}

function faultsOfLife(week: readonly ScoredSession[], wish: WeekWish): number {
  const isFree = (day: number) => !wish.busy.includes(day) && !week.some((s) => s.offset === day);
  // Some days named and not others: with hours on every day, a rest day is no fault.
  const empty =
    wish.named.length <= week.length + wish.busy.length ? wish.named.filter(isFree).length : 0;
  let moved = 0;
  for (const held of wish.inPlace) {
    moved += Number(!week.some((s) => `${s.type}:${s.offset}` === held));
  }
  return (
    week.filter((s) => !s.isTimed).length * COST.noHour +
    moved * COST.moved +
    empty * COST.emptyHours
  );
}

/** What only the lengths and the days taken together cost, once the week is laid. */
export function costOfLaying(week: readonly ScoredSession[], wish: WeekWish): number {
  const offsets = week.map((s) => s.offset);
  return faultsOfSpacing(week, wish) + costOfRest(offsets, wish) + faultsOfLife(week, wish);
}

/** What the week leaves to be desired: the lower the better, zero for a week with no fault. */
export function weekCost(week: readonly ScoredSession[], wish: WeekWish): number {
  // A week may hold a long ride and a long run: the longest is the one its day is kept for.
  const longest = Math.max(...week.filter((s) => s.role === 'long').map((s) => s.minutes));
  return week.reduce(
    (cost, s, i) =>
      cost +
      costOfDay(s, s.role === 'long' && s.minutes === longest, wish) +
      costBeside(s, week.slice(0, i), wish),
    costOfMix(week, wish) + costOfWork(week, wish) + costOfLaying(week, wish),
  );
}
