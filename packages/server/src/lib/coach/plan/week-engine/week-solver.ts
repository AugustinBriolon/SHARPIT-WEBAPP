import {
  COST,
  costBeside,
  costOfDay,
  costOfMix,
  costOfRest,
  subsets,
  costOfLaying,
  costOfWork,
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

/** A week found, and the space it comes from. */
export type Laid = { options: readonly DayOption[]; cost: number; space: WeekSpace };

/** Longest window solved: two weeks. */
const MOST_DAYS = 14;
const minutes = new Float64Array(MOST_DAYS);

/**
 * Minutes for each session, written in `minutes`: the load shared by weight, what a bound refuses
 * given to the others.
 */
function size(options: readonly DayOption[], target: number) {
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
}

/** A session with its place, waiting for its minutes. */
const placedOf = ({ offset, type, job }: DayOption): ScoredSession => ({
  offset,
  type,
  role: job,
  isHard: job === 'hard',
  minutes: 0,
  load: 0,
  // Which muscles is settled after the days are: two sessions never work the same.
  focus: `${offset}`,
  isTimed: true,
});

/** Sizes the sessions laid, and writes their minutes on them. */
function sizeOn(week: readonly ScoredSession[], options: readonly DayOption[], target: number) {
  size(options, target);
  for (let i = 0; i < week.length; i += 1) {
    week[i].minutes = minutes[i];
    week[i].load = minutes[i] * options[i].rate;
  }
}

/** A laid week's whole cost, counted from nothing: what the search must agree with. */
export function costOfLaid(options: readonly DayOption[], target: number, wish: WeekWish): number {
  const week = options.map(placedOf);
  sizeOn(week, options, target);
  return weekCost(week, wish);
}

/** The best weeks held, cheapest first; the last one's cost is the bar a branch must beat. */
class Best {
  readonly weeks: Laid[] = [];
  constructor(private readonly most: number) {}
  bar = Infinity;
  add(week: Laid) {
    if (week.cost >= this.bar) {
      return;
    }
    const at = this.weeks.findIndex((other) => other.cost > week.cost);
    this.weeks.splice(at < 0 ? this.weeks.length : at, 0, week);
    if (this.weeks.length > this.most) {
      this.weeks.pop();
    }
    this.bar = this.weeks.length < this.most ? Infinity : this.weeks[this.weeks.length - 1].cost;
  }
}

export type Solved = {
  weeks: Laid[];
  /** Branches read; the others were left on a proof that they cost more. */
  read: number;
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
  /** What its make-up costs, and the least its lengths add to it whatever the load. */
  makeUp: number;
  lengths: number;
  /** The least its sessions cost on their days. */
  alone: number;
};

/** Days a search is always taken to its end for. */
const EXACT_DAYS = 7;

/** One of a day's options, with all that is asked of it at every branch worked out once. */
type Choice = {
  option: DayOption;
  placed: ScoredSession;
  kind: number;
  /** What it costs on its day, whatever the rest holds. */
  alone: number;
  load: Reach;
};

/** What the options of one job and sport have in common, over the days that may hold them. */
type Kind = {
  option: DayOption;
  /** A session of the kind, for what does not read its day. */
  sample: ScoredSession;
  days: number;
  /** The least one costs on its day, whichever it is. */
  alone: number;
  minutes: Reach;
  load: Reach;
  /** Every length it may be given, by its bounds, and whether only the day after a hard one gives it. */
  shapes: { shape: DayOption; isAfter: boolean }[];
};

type Prepared = {
  space: WeekSpace;
  wish: WeekWish;
  days: Choice[][];
  kinds: Kind[];
  /** The least the days trained can cost, whichever they are. */
  rest: number;
};

const kindOf = ({ job, type }: DayOption) => `${job}:${type}`;
const widest = (a: Reach, b: Reach): Reach => ({
  min: Math.min(a.min, b.min),
  max: Math.max(a.max, b.max),
});

const isSameShape = (a: DayOption, b: DayOption) =>
  a.min === b.min && a.max === b.max && a.rate === b.rate && a.weight === b.weight;

function withShape(shapes: Kind['shapes'], shape: DayOption, isAfter: boolean): Kind['shapes'] {
  const same = shapes.find((other) => isSameShape(other.shape, shape));
  if (!same) {
    return [...shapes, { shape, isAfter }];
  }
  // A day that gives this length by itself asks for no hard one before it.
  return isAfter || !same.isAfter
    ? shapes
    : shapes.map((other) => (other === same ? { shape, isAfter } : other));
}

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
        const known = kinds[kind] ?? {
          option,
          sample: placedOf(option),
          days: 0,
          alone: Infinity,
          minutes,
          load,
          shapes: [],
        };
        kinds[kind] = {
          ...known,
          days: known.days + 1,
          minutes: widest(known.minutes, minutes),
          load: widest(known.load, load),
          shapes: withShape(withShape(known.shapes, option, false), after, true),
        };
        const placed = placedOf(option);
        const alone = costOfDay(placed, option.job === 'long', wish);
        kinds[kind].alone = Math.min(kinds[kind].alone, alone);
        return {
          option,
          placed,
          kind,
          alone,
          load,
        };
      })
      // The cheapest first: a good week found early closes more branches.
      .sort((a, b) => a.alone - b.alone),
  );
  const offsets = space.days.map(([option]) => option.offset);
  const rest =
    offsets.length <= EXACT_DAYS
      ? Math.min(...subsets(offsets, space.sessions).map((trained) => costOfRest(trained, wish)))
      : 0;
  return { space, wish, days, kinds, rest };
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
      const made: Kind[] = [];
      full.forEach((n, i) => {
        for (let k = 0; k < n; k += 1) {
          made.push(kinds[i]);
        }
      });
      const lifts = made.filter(({ option }) => option.job === 'strength').length;
      if (left === 0 && lifts === space.strength) {
        const makeUp = costOfMix(
          made.map((kind) => kind.sample),
          wish,
        );
        const alone = made.reduce((sum, kind) => sum + kind.alone, 0);
        mixes.push({ count: full, makeUp, lengths: leastOfSizes(made, wish), alone });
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
 * Branches read at most when the window passes seven days. A week is always gone through to its
 * end; two at once hold half a billion ways, and there the cheapest mixes are read first.
 */
const MOST_READ = 20_000;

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
    .sort((a, b) => leastOf(a.mix) - leastOf(b.mix));
  const isWeek = spaces.every(({ space }) => space.days.length <= EXACT_DAYS);
  const limit = isWeek ? Infinity : MOST_READ;
  let read = 0;
  for (const { week, mix } of mixes) {
    if (leastOf(mix) >= best.bar || read >= limit) {
      break;
    }
    read += layMix(week, mix, best, limit - read);
  }
  return { weeks: best.weeks, read };
}

const leastOf = (mix: Mix) => mix.makeUp + mix.lengths + mix.alone;

/** Ways to size a mix tried for its bound: past them the wider one does. */
const MOST_SHAPES = 200;

/**
 * The least a mix's lengths and load can cost, sized as the week will be, over every length its
 * sessions may be given. Without it a week that cannot reach its load costs the same on all its
 * days, and every one of them had to be read.
 */
function leastOfWork({ space, wish, kinds }: Prepared, mix: Mix): number {
  const laid: DayOption[] = [];
  const week: ScoredSession[] = [];
  let least = Infinity;
  let tried = 0;
  // One session at most follows each hard one.
  const hard = mix.count.reduce((sum, n, i) => sum + (kinds[i].option.job === 'hard' ? n : 0), 0);
  const pick = (kind: number, from: number, left: number, afterHard: number) => {
    if (tried > MOST_SHAPES) {
      return;
    }
    if (kind === kinds.length) {
      tried += 1;
      sizeOn(week, laid, space.target);
      least = Math.min(least, costOfWork(week, wish));
      return;
    }
    if (left === 0) {
      pick(kind + 1, 0, mix.count[kind + 1] ?? 0, afterHard);
      return;
    }
    const { shapes, sample } = kinds[kind];
    for (let i = from; i < shapes.length; i += 1) {
      const { shape, isAfter } = shapes[i];
      if (isAfter && afterHard === 0) {
        continue;
      }
      laid.push(shape);
      // A day each: which one it is does not matter here.
      week.push({ ...sample, offset: week.length });
      pick(kind, i, left - 1, afterHard - Number(isAfter));
      laid.pop();
      week.pop();
    }
  };
  pick(0, 0, mix.count[0], hard);
  return tried > MOST_SHAPES ? mix.lengths : least;
}

/** Every way to lay one mix on the days that may still beat the weeks held. */
function layMix(week: Prepared, mix: Mix, best: Best, most: number): number {
  const { space, wish, kinds, rest } = week;
  if (leastOf(mix) + rest >= best.bar) {
    return 0;
  }
  const work = leastOfWork(week, mix);
  if (mix.makeUp + mix.alone + rest + work >= best.bar) {
    return 0;
  }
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
  const before: ScoredSession[] = [];
  let read = 0;
  // The least and the most load the sessions laid, and those still to lay, can carry.
  const from = (side: 'min' | 'max') =>
    mix.count.reduce((sum, n, i) => sum + n * kinds[i].load[side], 0);
  // `cost` is what is certain: the make-up, the days taken and their neighbours.
  const visit = (day: number, cost: number, low: number, high: number) => {
    const missing = space.sessions - laid.length;
    if (missing > days.length - day || read >= most) {
      return;
    }
    read += 1;
    const gap =
      Math.max(0, wish.targetLoad - high) * under + Math.max(0, low - wish.targetLoad) * over;
    if (cost + least[day][missing] + Math.max(work, mix.lengths + gap) >= best.bar) {
      return;
    }
    if (missing === 0) {
      sizeOn(before, laid, space.target);
      const known = cost - rest + costOfWork(before, wish);
      if (known < best.bar) {
        const total = known + costOfLaying(before, wish);
        best.add({ options: [...laid], cost: total, space });
      }
      return;
    }
    for (const { option, placed, alone, kind, load } of days[day]) {
      if (left[kind] === 0) {
        continue;
      }
      // The cheapest come first: past the bar on its day alone, so are those after it.
      const ahead = (least[day + 1][missing - 1] ?? Infinity) + work;
      if (cost + alone + ahead >= best.bar) {
        break;
      }
      const next = cost + alone + costBeside(placed, before, wish);
      if (next + ahead >= best.bar) {
        continue;
      }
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
  visit(0, mix.makeUp + rest, from('min'), from('max'));
  return read;
}
