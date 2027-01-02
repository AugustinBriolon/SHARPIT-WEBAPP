import { describe, expect, it, vi } from 'vitest';

vi.mock('@sharpit/db/client', () => ({ prisma: {} }));
vi.mock('@sharpit/server/lib/redis', () => ({ redis: null }));

const { buildMuscleTimeline, plannedMoment, plannedStimuli, stillToDo, strengthFeltBias } =
  await import('./muscle-timeline');
const { computeMuscleFreshness, enduranceStimuli, strengthStimuli } =
  await import('./muscle-freshness');

const at = (iso: string) => new Date(`${iso}:00.000Z`);
const now = at('2027-01-02T08:00');

const run = (iso: string, load: number) => ({
  id: iso,
  type: 'RUN' as const,
  date: at(iso),
  rpe: null,
  stimuli: enduranceStimuli({ type: 'RUN', date: at(iso), load, durationSec: null }),
});
const squats = (iso: string) => ({
  id: iso,
  type: 'STRENGTH' as const,
  date: at(iso),
  rpe: 4,
  stimuli: strengthStimuli({
    exercise: 'Squat gobelet',
    exerciseCatalogId: '1760',
    sets: 8,
    rpe: 8,
    date: at(iso),
  }),
});
const done = [run('2026-12-20T10:00', 40), run('2026-12-26T10:00', 40), squats('2026-12-31T18:00')];

/** The athlete's own 2 January 2027: two blocks of ten minutes at tempo. */
const tempo = {
  id: 'tempo',
  type: 'RUN' as const,
  title: 'Course · Tempo 2 × 10 min',
  date: at('2027-01-02T00:00'),
  startTime: '11:15',
  durationMin: 55,
  load: 43,
  intensity: 'TEMPO' as const,
  strengthPrescription: null,
};
const build = (planned: (typeof tempo)[], overrides = {}) =>
  buildMuscleTimeline({ done, planned, overrides, asOf: now, now });
const quadsAt = (timeline: ReturnType<typeof build>, iso: string) =>
  timeline.freshness.quads![timeline.times.indexOf(at(iso).toISOString())]!;

describe('buildMuscleTimeline', () => {
  it('runs from two days before to the end of the second day after', () => {
    const { times } = build([]);
    expect(times[0]).toBe('2026-12-31T00:00:00.000Z');
    expect(times.at(-1)).toBe('2027-01-05T00:00:00.000Z');
    expect(times).toEqual([...times].sort());
  });

  it('says now what the page has always said', () => {
    const quads = computeMuscleFreshness(
      done.flatMap(({ stimuli }) => stimuli),
      now,
    ).find(({ muscle }) => muscle === 'quads');
    expect(quadsAt(build([]), '2027-01-02T08:00')).toBe(quads!.freshnessPct);
  });

  it('only climbs while nothing is planned', () => {
    const timeline = build([]);
    const ahead = timeline.freshness.quads!.slice(
      timeline.times.indexOf('2027-01-02T08:00:00.000Z'),
    );
    expect(ahead).toEqual([...ahead].sort((a, b) => a - b));
  });

  it('drops at a planned session by what its load puts on the muscle', () => {
    const timeline = build([tempo]);
    const before = timeline.times.indexOf('2027-01-02T11:14:59.999Z');
    const [fresh, loaded] = timeline.freshness.quads!.slice(before, before + 2);
    // 43 TSS of running are 43 / 14 hard sets on the quads, over a capacity of 10.
    expect(fresh! - loaded!).toBeGreaterThanOrEqual(30);
    expect(fresh! - loaded!).toBeLessThanOrEqual(32);
    expect(quadsAt(timeline, '2027-01-04T09:00')).toBeLessThan(
      quadsAt(build([]), '2027-01-04T09:00'),
    );
    expect(timeline.sessions.at(-1)).toMatchObject({
      id: 'tempo',
      isPlanned: true,
      at: '2027-01-02T11:15:00.000Z',
      doses: { quads: 3.07 },
    });
  });

  it('starts from what the athlete said, then adds what is planned', () => {
    const overrides = { quads: { freshnessPct: 50, at: '2027-01-02T07:00:00.000Z' } };
    expect(quadsAt(build([], overrides), '2027-01-02T08:00')).toBe(50);
    // Half of it gone after the muscle's half-life, thirty hours.
    expect(quadsAt(build([], overrides), '2027-01-03T15:00')).toBe(76);
    expect(quadsAt(build([tempo], overrides), '2027-01-03T15:00')).toBeLessThan(65);
  });

  it('gives no curve to a muscle it knows nothing of', () => {
    expect(build([]).freshness).not.toHaveProperty('forearms');
  });
});

describe('plannedStimuli', () => {
  const quads = (session: Partial<typeof tempo>) =>
    plannedStimuli({ ...tempo, ...session } as never, now, 0).find((s) => s.muscle === 'quads')
      ?.hardSets ?? 0;

  it('reads the intensity when the plan gives no load', () => {
    const easy = quads({ load: null as never, intensity: 'RECOVERY' as never });
    const hard = quads({ load: null as never, intensity: 'THRESHOLD' as never });
    // Hours × IF² × 100, the week engine's own convention.
    expect(easy * 14).toBeCloseTo((55 / 60) * 0.55 ** 2 * 100, 5);
    expect(hard / easy).toBeCloseTo((0.95 / 0.55) ** 2, 5);
  });

  it('reads a strength session exercise by exercise, as hard as it is meant to be', () => {
    const set = { reps: 10, order: 0, sets: 4, exercise: 'Squat gobelet', intent: 'STRENGTH' };
    const session = (intensity: string) => ({
      type: 'STRENGTH',
      intensity,
      strengthPrescription: {
        version: 1,
        sets: [
          { ...set, exerciseCatalogId: '1760' },
          { ...set, exercise: 'Étirement du quadriceps', intent: 'MOBILITY' },
        ],
      },
    });
    expect(quads(session('TEMPO') as never)).toBeCloseTo(4 * (6 / 8), 5);
    expect(quads(session('THRESHOLD') as never)).toBeCloseTo(4, 5);
    expect(quads({ type: 'STRENGTH', strengthPrescription: null } as never)).toBe(0);
  });
});

it('learns how hard this athlete finds their strength sessions', () => {
  const rated = (...rpes: number[]) => rpes.map((rpe) => ({ type: 'STRENGTH' as const, rpe }));
  expect(strengthFeltBias(rated(4, 5, 4, 1, 4, 6))).toBe(-1);
  expect(strengthFeltBias(rated(1, 1, 1))).toBe(-2);
  expect(strengthFeltBias(rated(9, 9))).toBe(0);
});

it('expects a session of today in an hour when its own has gone by', () => {
  const today = { date: at('2027-01-02T00:00'), startTime: '07:00' };
  expect(plannedMoment(today, now)).toEqual(at('2027-01-02T09:00'));
  expect(plannedMoment(today, at('2027-01-02T23:30'))).toBeNull();
  expect(plannedMoment({ ...today, startTime: null }, now)).toEqual(at('2027-01-02T18:00'));
});

it('does not count twice a session done and not yet linked to the plan', () => {
  expect(stillToDo([tempo], [run('2027-01-02T07:10', 40)])).toEqual([]);
  expect(stillToDo([tempo], done)).toHaveLength(1);
});
