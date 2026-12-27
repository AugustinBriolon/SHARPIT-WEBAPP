import {
  COST,
  costBeside,
  costOfDay,
  costOfMix,
  costOfRest,
  costOfSizes,
  weekCost,
  type ScoredSession,
  type WeekWish,
} from './week-search';

/**
 * The exact search for an athlete's week (ADR-240): every way to give each day a job and a sport,
 * by branch and bound. A branch is left only when what it already costs, plus the least its days
 * ahead can cost, is past the best weeks held: nothing is sampled, so what comes out is the best of
 * the whole space under the score.
 */

export type Job = 'long' | 'hard' | 'easy' | 'strength' | 'mobility';

/** One thing a day may hold. */
export type DayOption = {
  offset: number;
  job: Job;
  type: string;
  /** Shortest and longest it may run that day, in minutes. */
  min: number;
  max: number;
  /** Load a minute carries, about. */
  rate: number;
  /** Share of the load it takes, beside the week's other sessions. */
  weight: number;
  /** What it becomes the day after a hard one. */
  after?: DayOption;
};

export type WeekSpace = {
  /** What each open day may hold, by day. */
  days: readonly (readonly DayOption[])[];
  /** Sessions the week holds, and how many of them are hard, strength and long at most. */
  sessions: number;
  hard: number;
  strength: number;
  long: number;
  /** Load the sessions share. */
  target: number;
};

type Placed = Pick<ScoredSession, 'offset' | 'type' | 'role' | 'isHard'>;
const placedOf = ({ offset, type, job }: DayOption): Placed => ({
  offset,
  type,
  role: job,
  isHard: job === 'hard',
});

/** A week found, and the space it comes from. */
export type Laid = { options: readonly DayOption[]; cost: number; space: WeekSpace };

/** Longest window solved: two weeks. */
const MOST_DAYS = 14;
const minutes = new Float64Array(MOST_DAYS);

/**
 * Minutes for each session, written in `minutes`: the load shared by weight, what a bound refuses
 * given to the others. Returns the week's load.
 */
function size(options: readonly DayOption[], target: number): number {
  let budget = target;
  let weight = 0;
  for (let i = 0; i < options.length; i += 1) {
    const o = options[i];
    minutes[i] = o.weight === 0 ? o.min : 0;
    budget -= minutes[i] * o.rate;
    weight += o.weight;
  }
  // Those their bounds stop are set first; the last round shares what is left among the others.
  for (let pass = 0; pass < 3; pass += 1) {
    const share = Math.max(0, budget) / Math.max(1e-6, weight);
    for (let i = 0; i < options.length; i += 1) {
      const o = options[i];
      const want = (share * o.weight) / o.rate;
      if (minutes[i] === 0 && (pass === 2 || want < o.min || want > o.max)) {
        minutes[i] = Math.min(o.max, Math.max(o.min, want));
        budget -= minutes[i] * o.rate;
        weight -= o.weight;
      }
    }
  }
  return target - budget;
}

const written = (options: readonly DayOption[]): ScoredSession[] =>
  options.map((o, i) => ({
    ...placedOf(o),
    minutes: minutes[i],
    load: minutes[i] * o.rate,
    // Which muscles is settled after the days are: two sessions never work the same.
    focus: `${o.offset}`,
    isTimed: true,
  }));

/** A laid week's whole cost, counted from nothing: what the search must agree with. */
export function costOfLaid(options: readonly DayOption[], target: number, wish: WeekWish): number {
  size(options, target);
  return weekCost(written(options), wish);
}

/** The best weeks held, cheapest first; the last one's cost is the bar a branch must beat. */
class Best {
  readonly weeks: Laid[] = [];
  constructor(private readonly most: number) {}
  get bar(): number {
    return this.weeks.length < this.most ? Infinity : this.weeks[this.weeks.length - 1].cost;
  }
  add(week: Laid) {
    if (week.cost >= this.bar) {
      return;
    }
    const at = this.weeks.findIndex((other) => other.cost > week.cost);
    this.weeks.splice(at < 0 ? this.weeks.length : at, 0, week);
    if (this.weeks.length > this.most) {
      this.weeks.pop();
    }
  }
}

export type Solved = {
  weeks: Laid[];
  /** Weeks laid to the end; the others were left on a proof that they cost more. */
  scored: number;
};

/** Weeks a space holds, counted without writing them. */
export function sizeOfSpace(space: WeekSpace): number {
  let ways = new Map<string, number>([['0,0,0,0', 1]]);
  for (const options of space.days) {
    const next = new Map(ways);
    for (const [key, count] of ways) {
      const [sessions, hard, strength, long] = key.split(',').map(Number);
      for (const { job } of options) {
        const to = [
          sessions + 1,
          hard + Number(job === 'hard'),
          strength + Number(job === 'strength'),
          long + Number(job === 'long'),
        ];
        if (
          to[0] <= space.sessions &&
          to[1] <= space.hard &&
          to[2] <= space.strength &&
          to[3] <= space.long
        ) {
          next.set(to.join(), (next.get(to.join()) ?? 0) + count);
        }
      }
    }
    ways = next;
  }
  return [...ways].reduce((sum, [key, count]) => {
    const [sessions, , strength] = key.split(',').map(Number);
    return sessions === space.sessions && strength === space.strength ? sum + count : sum;
  }, 0);
}

/** What a week is made of, before its days: so many of each option. */
type Mix = {
  count: number[];
  /** What its make-up costs, and the least its lengths add to it. */
  makeUp: number;
  cost: number;
};

/** One of a day's options, with all that is asked of it at every branch worked out once. */
type Choice = {
  option: DayOption;
  placed: Placed;
  kind: number;
  /** What it costs on its day, whatever the rest holds. */
  alone: number;
  load: Reach;
};

/** What the options of one job and sport have in common, over the days that may hold them. */
type Kind = { option: DayOption; days: number; minutes: Reach; load: Reach };

type Prepared = { space: WeekSpace; wish: WeekWish; days: Choice[][]; kinds: Kind[] };

const kindOf = ({ job, type }: DayOption) => `${job}:${type}`;
const widest = (a: Reach, b: Reach): Reach => ({
  min: Math.min(a.min, b.min),
  max: Math.max(a.max, b.max),
});

function prepared(space: WeekSpace, wish: WeekWish): Prepared {
  const index = new Map<string, number>();
  const kinds: Kind[] = [];
  const days = space.days.map((options) =>
    options
      .map((option): Choice => {
        const { min, max, rate, after = option } = option;
        const minutes = widest({ min, max }, after);
        const load = widest(
          { min: min * rate, max: max * rate },
          { min: after.min * after.rate, max: after.max * after.rate },
        );
        const kind = index.get(kindOf(option)) ?? kinds.length;
        index.set(kindOf(option), kind);
        const known = kinds[kind] ?? { option, days: 0, minutes, load };
        kinds[kind] = {
          option,
          days: known.days + 1,
          minutes: widest(known.minutes, minutes),
          load: widest(known.load, load),
        };
        const placed = placedOf(option);
        return {
          option,
          placed,
          kind,
          alone: costOfDay(placed, option.job === 'long', wish),
          load,
        };
      })
      // The cheapest first: a good week found early closes more branches.
      .sort((a, b) => a.alone - b.alone),
  );
  return { space, wish, days, kinds };
}

/**
 * The mixes a space allows, cheapest first, each with the least it can cost: what is missing from
 * it is missing whatever its days are.
 */
function mixesOf({ space, wish, kinds }: Prepared): Mix[] {
  const limit = { hard: space.hard, strength: space.strength, long: space.long };
  const mixes: Mix[] = [];
  const pick = (at: number, count: number[], left: number) => {
    if (left === 0 || at === kinds.length) {
      const full = [...count, ...kinds.slice(count.length).map(() => 0)];
      const made = kinds.flatMap((kind, i) => Array.from({ length: full[i] }, () => kind));
      const lifts = made.filter(({ option }) => option.job === 'strength').length;
      if (left === 0 && lifts === space.strength) {
        const makeUp = costOfMix(
          made.map(({ option }) => placedOf(option)),
          wish,
        );
        mixes.push({ count: full, makeUp, cost: makeUp + leastOfSizes(made, wish) });
      }
      return;
    }
    const { job } = kinds[at].option;
    const used = count.reduce((sum, n, i) => sum + (kinds[i].option.job === job ? n : 0), 0);
    const room = (limit[job as keyof typeof limit] ?? Infinity) - used;
    for (let n = Math.min(left, room, kinds[at].days); n >= 0; n -= 1) {
      pick(at + 1, [...count, n], left - n);
    }
  };
  pick(0, [], space.sessions);
  return mixes;
}

/** Shortest and longest a kind runs, over the days that may hold it and after a hard day or not. */
type Reach = { min: number; max: number };

/** What a mix adds at least, the load aside, by what its lengths cannot mend. */
function leastOfSizes(made: readonly Kind[], wish: WeekWish): number {
  const long = made.find(({ option }) => option.job === 'long');
  const goal = long ? wish.longGoal(long.option.type) : null;
  let cost = long && goal ? COST.shortLong * Math.max(0, 1 - long.minutes.max / goal) : 0;
  const total = { min: 0, max: 0 };
  const bySport = new Map<string, Reach>();
  for (const { option, minutes } of made.filter((kind) => kind.option.weight > 0)) {
    const { min, max } = minutes;
    const sum = bySport.get(option.type) ?? { min: 0, max: 0 };
    bySport.set(option.type, { min: sum.min + min, max: sum.max + max });
    total.min += min;
    total.max += max;
  }
  if (total.max > 0) {
    const off = Object.entries(wish.raceShare).reduce((sum, [sport, share]) => {
      const { min, max } = bySport.get(sport) ?? { min: 0, max: 0 };
      const low = min / Math.max(1, min + total.max - max);
      const high = max / Math.max(1, max + total.min - min);
      return sum + Math.max(0, low - share, share - high);
    }, 0);
    cost += (off / 2) * COST.raceBalance;
  }
  return cost;
}

/**
 * Weeks written at most when the window passes seven days. A week is always gone through to its
 * end; two at once hold half a billion ways, and there the cheapest mixes are read first.
 */
const MOST_SCORED = 30_000;
const EXACT_DAYS = 7;

/**
 * Mix by mix, then day by day, by branch and bound. `most` weeks come out, the cheapest of all the
 * spaces: each may ask for its own count of sessions, and brings its own wish.
 */
export function solveWeek(
  spaces: readonly { space: WeekSpace; wish: WeekWish }[],
  most: number,
): Solved {
  const best = new Best(most);
  const mixes = spaces
    .map(({ space, wish }) => prepared(space, wish))
    .flatMap((week) => mixesOf(week).map((mix) => ({ week, mix })))
    .sort((a, b) => a.mix.cost - b.mix.cost);
  const isWeek = spaces.every(({ space }) => space.days.length <= EXACT_DAYS);
  const limit = isWeek ? Infinity : MOST_SCORED;
  let scored = 0;
  for (const { week, mix } of mixes) {
    if (mix.cost >= best.bar || scored >= limit) {
      break;
    }
    scored += layMix(week, mix, best, limit - scored);
  }
  return { weeks: best.weeks, scored };
}

/** Every way to lay one mix on the days that may still beat the weeks held. */
function layMix(week: Prepared, mix: Mix, best: Best, most: number): number {
  const { space, wish, kinds } = week;
  const left = [...mix.count];
  const days = week.days.map((choices) => choices.filter(({ kind }) => left[kind] > 0));
  // Least the days from `day` on can cost with `count` sessions among them.
  const least = Array.from({ length: days.length + 1 }, (_, day) => {
    const floors = days
      .slice(day)
      .map((options) => options[0]?.alone ?? Infinity)
      .sort((a, b) => a - b);
    return floors.reduce<number[]>((sums, floor) => [...sums, sums[sums.length - 1] + floor], [0]);
  });
  const under = COST.underLoad / Math.max(1, wish.targetLoad);
  const over = COST.overLoad / Math.max(1, wish.targetLoad);
  const laid: DayOption[] = [];
  const before: Placed[] = [];
  let scored = 0;
  // The least and the most load the sessions laid, and those still to lay, can carry.
  const from = (side: 'min' | 'max') =>
    mix.count.reduce((sum, n, i) => sum + n * kinds[i].load[side], 0);
  // With a session on every open day, the days trained are known before any is laid.
  const rest =
    space.sessions === days.length
      ? costOfRest(
          space.days.map(([option]) => option.offset),
          wish,
        )
      : 0;
  const visit = (day: number, cost: number, low: number, high: number) => {
    const missing = space.sessions - laid.length;
    if (missing > days.length - day || scored >= most) {
      return;
    }
    const gap =
      Math.max(0, wish.targetLoad - high) * under + Math.max(0, low - wish.targetLoad) * over;
    if (cost + least[day][missing] + gap >= best.bar) {
      return;
    }
    if (missing === 0) {
      scored += 1;
      const load = size(laid, space.target);
      const off =
        Math.max(0, wish.targetLoad - load) * under + Math.max(0, load - wish.targetLoad) * over;
      // Its days and its load are enough to leave most weeks: the rest only adds to them.
      if (cost + off < best.bar) {
        // The days and the make-up are counted already: what was only their least gives way.
        const sure = cost - mix.cost - rest + mix.makeUp;
        best.add({ options: [...laid], cost: sure + costOfSizes(written(laid), wish), space });
      }
      return;
    }
    for (const { option, placed, alone, kind, load } of days[day]) {
      if (left[kind] === 0) {
        continue;
      }
      const next = cost + alone + costBeside(placed, before, wish);
      left[kind] -= 1;
      const last = laid[laid.length - 1];
      const isAfterHard = last?.job === 'hard' && last.offset === option.offset - 1;
      laid.push(isAfterHard && option.after ? option.after : option);
      before.push(placed);
      const span = kinds[kind].load;
      visit(day + 1, next, low + load.min - span.min, high + load.max - span.max);
      laid.pop();
      before.pop();
      left[kind] += 1;
    }
    visit(day + 1, cost, low, high);
  };
  visit(0, mix.cost + rest, from('min'), from('max'));
  return scored;
}
