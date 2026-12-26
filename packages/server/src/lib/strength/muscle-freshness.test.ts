import { describe, expect, it, vi } from 'vitest';

const prisma = vi.hoisted(() => ({
  activity: { findMany: vi.fn() },
  observation: { findMany: vi.fn() },
  featureSet: { findMany: vi.fn() },
}));
vi.mock('@sharpit/db/client', () => ({ prisma }));

const { computeMuscleFreshness, enduranceStimuli, loadMuscleFreshness, strengthStimuli, MUSCLES } =
  await import('./muscle-freshness');

const day = (iso: string) => new Date(`${iso}T10:00:00Z`);
const bench = (date: Date, sets = 4) =>
  strengthStimuli({ exercise: 'Développé couché', exerciseCatalogId: '0025', sets, rpe: 8, date });

function freshness(stimuli: Parameters<typeof computeMuscleFreshness>[0], asOf: Date) {
  return Object.fromEntries(computeMuscleFreshness(stimuli, asOf).map((m) => [m.muscle, m]));
}

it('reads the muscle from the movement when the catalog has no picture of it', () => {
  const muscleOf = (exercise: string) =>
    strengthStimuli({ exercise, exerciseCatalogId: null, sets: 3, rpe: 8, date: new Date() })[0]
      ?.muscle;
  expect(muscleOf('Exercice de mollet debout')).toBe('calves');
  expect(muscleOf('Développé militaire')).toBe('delts');
  expect(muscleOf('Pallof press')).toBe('abs');
  expect(muscleOf('Rotation thoracique')).toBeUndefined();
});

describe('strengthStimuli', () => {
  it('loads the target in full and its recruits at half', () => {
    expect(bench(day('2026-11-20'))).toEqual([
      { muscle: 'pectorals', at: day('2026-11-20'), hardSets: 4 },
      { muscle: 'triceps', at: day('2026-11-20'), hardSets: 2 },
      { muscle: 'delts', at: day('2026-11-20'), hardSets: 2 },
    ]);
  });

  it('loads the muscles of a coach-written session logged without catalog ids', () => {
    const session = [
      'Gobelet Squat (Tempo lent)',
      'Oiseau avec élastique (Band Pull-Apart)',
      'Tirage horizontal aux anneaux (Rowing)',
      'Tirage face avec élastique (Face Pull)',
      'Gainage planche (isométrique)',
    ];
    const muscles = new Set(
      session
        .flatMap((exercise) =>
          strengthStimuli({
            exercise,
            exerciseCatalogId: null,
            sets: 4,
            rpe: 7,
            date: day('2026-11-30'),
          }),
        )
        .map((stimulus) => stimulus.muscle),
    );
    expect([...muscles]).toEqual(
      expect.arrayContaining(['glutes', 'delts', 'upper back', 'abs', 'biceps']),
    );
  });

  it('tires nothing on a stretch or an unknown exercise', () => {
    const date = day('2026-11-20');
    expect(
      strengthStimuli({
        exercise: 'Hamstring stretch',
        exerciseCatalogId: null,
        sets: 3,
        rpe: null,
        date,
      }),
    ).toEqual([]);
    expect(
      strengthStimuli({
        exercise: 'zzz inconnu',
        exerciseCatalogId: null,
        sets: 3,
        rpe: null,
        date,
      }),
    ).toEqual([]);
  });
});

describe('enduranceStimuli', () => {
  it('puts a run on the legs and a swim on the back', () => {
    const run = enduranceStimuli({
      type: 'RUN',
      date: day('2026-11-20'),
      load: 60,
      durationSec: 3600,
    });
    expect(run.map((s) => s.muscle).sort()).toEqual(['calves', 'glutes', 'hamstrings', 'quads']);
    expect(run.find((s) => s.muscle === 'quads')?.hardSets).toBeCloseTo(60 / 14);
    const swim = enduranceStimuli({
      type: 'SWIM',
      date: day('2026-11-20'),
      load: null,
      durationSec: 3600,
    });
    expect(swim.map((s) => s.muscle)).toContain('lats');
  });

  const musclesOf = (sport: string | null) =>
    enduranceStimuli({
      type: 'OTHER',
      sport,
      date: day('2026-11-20'),
      load: 80,
      durationSec: 3600,
    }).map((s) => s.muscle);

  it('puts a sport the plan does not hold on the muscles it uses', () => {
    expect(musclesOf('soccer')).toEqual(
      expect.arrayContaining(['quads', 'hamstrings', 'calves', 'adductors']),
    );
    expect(musclesOf('bouldering')).toEqual(expect.arrayContaining(['forearms', 'lats']));
    expect(musclesOf('bouldering')).not.toContain('quads');
  });

  it('ignores sports that load no muscle, and those without a name', () => {
    expect(musclesOf('golf')).toEqual([]);
    expect(musclesOf('constructor')).toEqual([]);
    expect(musclesOf(null)).toEqual([]);
  });
});

describe('computeMuscleFreshness', () => {
  it('scores every muscle and calibrates the ones with too little history', () => {
    const result = freshness(bench(day('2026-11-20')), day('2026-11-21'));
    expect(Object.keys(result)).toHaveLength(MUSCLES.length);
    expect(result.pectorals).toMatchObject({ state: 'calibrating', freshnessPct: 100 });
    expect(result.quads).toMatchObject({ state: 'calibrating', lastLoadedAt: null });
  });

  it('reads the day after the biggest day as fatigued and recovers it over the days', () => {
    const history = [...bench(day('2026-11-10'), 6), ...bench(day('2026-11-20'), 12)];
    const nextDay = freshness(history, day('2026-11-21'));
    expect(nextDay.pectorals).toMatchObject({ state: 'fatigued', freshnessPct: 42 });
    const threeDaysOn = freshness(history, day('2026-11-23'));
    expect(threeDaysOn.pectorals.freshnessPct).toBeGreaterThan(nextDay.pectorals.freshnessPct);
    expect(threeDaysOn.pectorals.state).toBe('recovered');
  });

  it('reads the quads as worked an hour after a 75-minute ride scored from its power', () => {
    // The athlete's ride of 2026-12-03, after a run two days before. Stored with Strava's
    // suffer score (13) the legs read as fresh; with the load its power gives (75), as worked.
    const ride = (load: number) => [
      ...enduranceStimuli({ type: 'RUN', date: day('2026-12-01'), load: 34, durationSec: 2213 }),
      ...enduranceStimuli({ type: 'BIKE', date: day('2026-12-03'), load, durationSec: 4521 }),
    ];
    const asOf = new Date('2026-12-03T12:15:00Z');
    expect(freshness(ride(13), asOf).quads).toMatchObject({ state: 'recovered' });
    const scored = freshness(ride(75), asOf).quads;
    expect(scored.state).toBe('fatigued');
    expect(scored.freshnessPct).toBeLessThan(80);
  });

  it('reads the legs as tired hours after a run that came without a load', () => {
    // The athlete's run of 2026-12-24: 44 min at RPE 6, no load from the watch.
    const history = [
      ...enduranceStimuli({
        type: 'RUN',
        date: day('2026-12-20'),
        load: null,
        durationSec: 1500,
        rpe: 2,
      }),
      ...enduranceStimuli({
        type: 'RUN',
        date: new Date('2026-12-24T08:34:30Z'),
        load: null,
        durationSec: 2640,
        rpe: 6,
      }),
    ];
    const legs = freshness(history, new Date('2026-12-24T12:00:00Z'));
    expect(legs.calves.state).toBe('fatigued');
    expect(legs.quads.state).toBe('fatigued');
    expect(legs.glutes.freshnessPct).toBeGreaterThan(legs.calves.freshnessPct);
    expect(legs.pectorals.freshnessPct).toBe(100);
  });

  it('ignores sessions after the day read and before the window', () => {
    const history = [...bench(day('2026-09-01'), 12), ...bench(day('2026-11-25'), 12)];
    expect(freshness(history, day('2026-11-20')).pectorals.state).toBe('calibrating');
  });
});

describe('loadMuscleFreshness', () => {
  const activity = (overrides: object) => ({
    id: 'a',
    type: 'OTHER',
    sport: 'soccer',
    garminId: 'g1',
    stravaId: null,
    date: day('2026-12-25'),
    load: null,
    duration: 1800,
    rpe: null,
    strengthSets: [],
    ...overrides,
  });
  const earlier = activity({ id: 'b', garminId: 'g0', date: day('2026-12-10'), duration: 3600 });

  async function read(activities: object[], tssScore?: number) {
    prisma.activity.findMany.mockResolvedValue(activities);
    prisma.observation.findMany.mockResolvedValue([{ id: 'o1', externalId: 'g1' }]);
    prisma.featureSet.findMany.mockResolvedValue(
      tssScore === undefined ? [] : [{ sessionObsId: 'o1', data: { tssScore } }],
    );
    const result = await loadMuscleFreshness('athlete', new Date('2026-12-25T14:00:00Z'));
    return Object.fromEntries(result.map((m) => [m.muscle, m]));
  }

  it('tires the legs with a match, more when the heart says it was hard', async () => {
    const unscored = await read([earlier, activity({})]);
    const scored = await read([earlier, activity({})], 70);
    expect(unscored.quads.freshnessPct).toBeLessThan(100);
    expect(scored.quads.freshnessPct).toBeLessThan(unscored.quads.freshnessPct);
    expect(scored.pectorals.freshnessPct).toBe(100);
  });

  it('reads a HIIT recorded without a set as the sport it is', async () => {
    const hiit = { type: 'STRENGTH', sport: 'hiit' };
    const result = await read([{ ...earlier, ...hiit }, activity(hiit)]);
    expect(result.quads.freshnessPct).toBeLessThan(100);
  });

  it('counts the sets alone once a HIIT holds some', async () => {
    const result = await read([
      activity({
        type: 'STRENGTH',
        sport: 'hiit',
        strengthSets: [
          {
            exercise: 'Développé couché',
            exerciseCatalogId: '0025',
            sets: 4,
            rpe: 8,
            kind: 'NORMAL',
          },
        ],
      }),
    ]);
    expect(result.pectorals.lastLoadedAt).not.toBeNull();
    expect(result.quads.lastLoadedAt).toBeNull();
  });
});
