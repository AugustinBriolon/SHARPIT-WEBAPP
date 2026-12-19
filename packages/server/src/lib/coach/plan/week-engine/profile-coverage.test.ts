import { addDays, format } from 'date-fns';
import { describe, expect, it } from 'vitest';
import { sensitiveZonesFrom } from '@sharpit/app/lib/physical-health/sensitive-zones';
import type { GateContext } from '@sharpit/app/lib/plan-gate/types';
import {
  baseContext,
  decisionState,
  physicalHealthData,
} from '@sharpit/server/lib/plan-gate/test-fixtures';
import {
  buildWeek,
  type EngineProfile,
  type EngineSession,
  type WeekEngineInput,
} from './week-engine';

/**
 * Every setting an athlete can give SharpIt that bears on a week, and the change it must make
 * (ADR-201, ADR-202). One case per setting: the week built with it differs from the week built
 * without it, the way the setting asks. A setting with no case here is one the engine ignores.
 */

const START = new Date(2026, 6, 20); // Monday
const NOW = new Date(2026, 6, 19, 20);
const HARD = new Set(['TEMPO', 'THRESHOLD', 'VO2MAX']);
const dateOf = (offset: number) => format(addDays(START, offset), 'yyyy-MM-dd');

function stress(load: number, perWeek = 6): GateContext['dailyTrainingStress'] {
  return Array.from({ length: 42 }, (_, i) => addDays(START, -42 + i))
    .filter((date) => (date.getDay() + 6) % 7 < perWeek)
    .map((date) => ({ date, load }));
}

type Change = {
  gate?: Partial<GateContext>;
  input?: Partial<WeekEngineInput>;
  profile?: EngineProfile;
};

function week(change: Change = {}) {
  const input: WeekEngineInput = {
    start: START,
    days: 7,
    gate: {
      ...baseContext({ now: NOW, decision: decisionState(), dailyTrainingStress: stress(60) }),
      ...change.gate,
    },
    targetLoad: null,
    phase: null,
    races: [],
    history: [],
    locale: 'fr',
    profile: change.profile,
    ...change.input,
  };
  return buildWeek(input).sessions;
}

const hard = (sessions: EngineSession[]) => sessions.filter((s) => HARD.has(s.intensity));
const load = (sessions: EngineSession[]) => sessions.reduce((sum, s) => sum + s.load, 0);
const ofType = (sessions: EngineSession[], type: string) => sessions.filter((s) => s.type === type);
const weekday = (s: EngineSession) => addDays(START, s.dayOffset).getDay();
const minutes = (time: string | null) =>
  time ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) : null;
const exercises = (sessions: EngineSession[]) =>
  sessions.flatMap((s) => s.strengthPrescription?.sets.map((set) => set.exercise) ?? []);
const longest = (sessions: EngineSession[]) =>
  [...sessions]
    .filter((s) => s.type !== 'STRENGTH')
    .sort((a, b) => b.durationMin - a.durationMin)[0];

const knee = [
  {
    bodyRegion: 'Genou',
    type: 'PAIN',
    status: 'ACTIVE',
    severity: 5,
    affectsTraining: true,
    side: 'RIGHT',
  },
];
const shoulder = [
  {
    bodyRegion: 'Épaule',
    type: 'PAIN',
    status: 'ACTIVE',
    severity: 5,
    affectsTraining: true,
    side: 'LEFT',
  },
];
const structured = (days: NonNullable<GateContext['declaredWeek']>['days'], extra = {}) => ({
  declaredWeek: {
    version: 1 as const,
    targetSessionsPerWeek: null,
    availableWeekdays: [],
    days,
    ...extra,
  },
});

/** [setting, does the week answer it]. */
const CASES: [string, () => boolean][] = [
  [
    'Sports pratiqués',
    () =>
      week({ gate: { practicedSports: ['run'] } }).every(
        (s) => s.type === 'RUN' || s.type === 'STRENGTH',
      ),
  ],
  [
    'Jours libres déclarés',
    () =>
      week({ gate: { declaredWeekdays: [1, 3, 6] } }).every((s) => [1, 3, 6].includes(weekday(s))),
  ],
  [
    'Nombre de séances voulu',
    () =>
      week({ gate: { declaredSessionsPerWeek: 4 } }).length === 4 &&
      week({ gate: { declaredSessionsPerWeek: 6 } }).length === 6,
  ],
  [
    'Jour court',
    () =>
      week({ gate: structured({ '3': { length: 'short' } }) })
        .filter((s) => weekday(s) === 3)
        .every((s) => s.durationMin <= 60),
  ],
  [
    'Jour long',
    () => weekday(longest(week({ gate: structured({ '2': { length: 'long' } }) }))) === 2,
  ],
  [
    'Sports d’un jour',
    () =>
      week({ gate: structured({ '4': { sports: ['SWIM'] } }) })
        .filter((s) => weekday(s) === 4)
        .every((s) => s.type === 'SWIM'),
  ],
  [
    'Intensité voulue « tranquille »',
    () => hard(week({ gate: structured({}, { intensity: 'easy' }) })).length <= 1,
  ],
  [
    'Intensité voulue « intensive »',
    () =>
      hard(
        week({
          gate: {
            declaredSessionsPerWeek: 6,
            ...structured({}, { intensity: 'max', targetSessionsPerWeek: 6 }),
          },
        }),
      ).length === 3,
  ],
  [
    'Déplacement : sports permis',
    () =>
      week({
        gate: {
          restrictions: [
            {
              startDate: dateOf(1),
              endDate: dateOf(3),
              trainingConstraint: 'FULL',
              allowedDisciplines: ['RUN'],
            },
          ],
        },
      })
        .filter((s) => s.dayOffset >= 1 && s.dayOffset <= 3)
        .every((s) => s.type === 'RUN'),
  ],
  [
    'Contrainte : jour sans séance',
    () =>
      !week({
        gate: {
          restrictions: [
            {
              startDate: dateOf(5),
              endDate: dateOf(5),
              trainingConstraint: 'NONE',
              allowedDisciplines: [],
            },
          ],
        },
      }).some((s) => s.dayOffset === 5),
  ],
  [
    'Contrainte : jour allégé',
    () =>
      week({
        gate: {
          restrictions: [
            {
              startDate: dateOf(2),
              endDate: dateOf(2),
              trainingConstraint: 'REDUCED',
              allowedDisciplines: [],
            },
          ],
        },
      })
        .filter((s) => s.dayOffset === 2)
        .every((s) => !HARD.has(s.intensity) && s.durationMin <= 45),
  ],
  [
    'Statut : malade jusqu’à une date',
    () =>
      week({ gate: { activityStatus: { status: 'sick', untilDate: dateOf(2) } } }).every(
        (s) => s.dayOffset > 2,
      ),
  ],
  [
    'Statut : blessé',
    () =>
      hard(week({ gate: { activityStatus: { status: 'injured', untilDate: null } } })).length === 0,
  ],
  [
    'Course dans la semaine',
    () => {
      const sessions = week({ input: { races: [dateOf(6)] } });
      return !sessions.some((s) => s.dayOffset === 6) && hard(sessions).length <= 1;
    },
  ],
  [
    'Phase du plan',
    () => load(week({ input: { phase: 'TAPER' } })) < load(week({ input: { phase: 'BUILD' } })),
  ],
  [
    'Charge cible du plan',
    () => {
      const at = (targetLoad: number) =>
        load(week({ gate: { planWeeks: [{ weekStart: START, phase: 'BUILD', targetLoad }] } }));
      return at(500) > at(250) && Math.abs(at(250) - 250) / 250 < 0.2;
    },
  ],
  [
    'Charge des semaines passées',
    () =>
      load(week({ gate: { dailyTrainingStress: stress(90) } })) >
      load(week({ gate: { dailyTrainingStress: stress(40) } })),
  ],
  [
    'Fatigue du moment (le jour même)',
    () => {
      const today = { trainingDayId: dateOf(0), now: new Date(2026, 6, 20, 7) };
      const tired = week({ gate: { ...today, fatigueTrainingCapacity: 'LIGHT_ONLY' } });
      const first = tired.find((s) => s.dayOffset === 0);
      return !!first && !HARD.has(first.intensity) && first.durationMin <= 45;
    },
  ],
  ['Avis médical attendu', () => hard(week({ gate: { medicalClearanceOwed: true } })).length === 0],
  [
    'Séances les mieux tenues',
    () => {
      const kept = Array.from({ length: 8 }, (_, i) => ({
        date: dateOf(-30 + i),
        type: 'BIKE' as const,
        intensity: 'THRESHOLD' as const,
        completed: true,
      }));
      const missed = kept.map((entry) => ({ ...entry, type: 'RUN' as const, completed: false }));
      return hard(week({ input: { history: [...kept, ...missed] } }))[0]?.type === 'BIKE';
    },
  ],
  [
    'Charges déjà soulevées',
    () =>
      exercises(week({ gate: { strengthBestKg: { 'squat gobelet': 24 } } })).includes(
        'Squat gobelet',
      ),
  ],
  [
    'Langue',
    () =>
      week({ input: { locale: 'en' } }).some(
        (s) => s.title.startsWith('Run') || s.title.startsWith('Ride'),
      ),
  ],
  [
    'Séances déjà prévues',
    () => {
      const existing = [
        {
          id: 'x',
          date: addDays(START, 2),
          type: 'RUN' as const,
          intensity: 'ENDURANCE' as const,
          completed: false,
          load: 60,
        },
      ];
      const sessions = week({ gate: { existingSessions: existing } });
      return !sessions.some((s) => s.dayOffset === 2) && load(sessions) < load(week());
    },
  ],
  [
    'Créneau d’un jour',
    () =>
      week({ gate: structured({ '1': { slots: [{ start: '18:00', end: '19:00' }] } }) })
        .filter((s) => weekday(s) === 1)
        .every((s) => s.startTime === '18:00' && s.durationMin <= 60),
  ],
  [
    'Heures au plus tôt et au plus tard',
    () =>
      week({ gate: structured({}, { earliestStart: '07:00', latestEnd: '09:00' }) }).every(
        (s) =>
          (minutes(s.startTime) ?? -1) >= 420 && (minutes(s.startTime) ?? 0) + s.durationMin <= 540,
      ),
  ],
  [
    'Agenda',
    () =>
      week({
        gate: {
          ...structured({}, { earliestStart: '06:00', latestEnd: '21:00' }),
          busyBlocks: Array.from({ length: 7 }, (_, i) => ({
            dayKey: dateOf(i),
            start: '06:00',
            end: '17:00',
          })),
        },
      }).every((s) => (minutes(s.startTime) ?? 0) >= 17 * 60),
  ],
  [
    'Date de la course visée',
    () =>
      load(week({ profile: { goal: { date: dateOf(10), discipline: 'RUN', runM: 21097 } } })) <
      load(week({ profile: { goal: { date: dateOf(120), discipline: 'RUN', runM: 21097 } } })),
  ],
  [
    'Discipline de la course visée',
    () => {
      const sessions = week({
        profile: { goal: { date: dateOf(90), discipline: 'RUN', runM: 42195 } },
      });
      return (
        ofType(sessions, 'RUN').length > ofType(sessions, 'BIKE').length &&
        longest(sessions).type === 'RUN'
      );
    },
  ],
  [
    'Distance de la course visée',
    () => {
      const long = (runM: number) =>
        longest(
          week({
            gate: { practicedSports: ['run'] },
            profile: { goal: { date: dateOf(90), discipline: 'RUN', runM } },
          }),
        ).durationMin;
      return long(42195) > long(10000);
    },
  ],
  [
    'Zone sensible : genou',
    () => {
      const sessions = week({ gate: { trainingZones: knee } });
      return (
        sensitiveZonesFrom(knee, NOW).length > 0 &&
        ofType(sessions, 'RUN').length < ofType(week(), 'RUN').length
      );
    },
  ],
  [
    'Zone sensible : épaule',
    () => {
      const sessions = week({ gate: { trainingZones: shoulder } });
      return (
        ofType(sessions, 'SWIM').length < ofType(week(), 'SWIM').length ||
        ofType(week(), 'SWIM').length === 0
      );
    },
  ],
  [
    'Lieu du renfo',
    () =>
      !exercises(
        week({ profile: { strengthVenue: 'bodyweight' }, gate: { strengthBestKg: { x: 1 } } }),
      ).includes('Squat gobelet') &&
      exercises(week({ profile: { strengthVenue: 'gym' } })).includes('Squat gobelet'),
  ],
  [
    'Longueur du bassin',
    () =>
      week({ profile: { defaultPoolLengthM: 25 } })
        .filter((s) => s.type === 'SWIM')
        .every(
          (s) =>
            (s.endurancePrescription as { poolLengthM?: number } | undefined)?.poolLengthM === 25,
        ),
  ],
  [
    'Âge',
    () => {
      const older = week({ profile: { birthDate: '1962-01-01' } });
      const days = hard(older).map((s) => s.dayOffset);
      return days.every((d, i) => i === 0 || d - days[i - 1] >= 3) && load(older) < load(week());
    },
  ],
  [
    'Seuils connus',
    () =>
      hard(week({ profile: { thresholds: { run: false, bike: false, swim: false } } })).every(
        (s) => s.intensity === 'TEMPO',
      ),
  ],
  [
    'Verdict du jour (le jour même)',
    () => {
      const today = { trainingDayId: dateOf(0), now: new Date(2026, 6, 20, 7) };
      const recover = week({
        gate: { ...today, decision: decisionState({ overallVerdict: 'RECOVER' } as never) },
      });
      const first = recover.find((s) => s.dayOffset === 0);
      return !!first && !HARD.has(first.intensity) && hard(recover).length >= 1;
    },
  ],
  [
    'Demande : plus de vélo',
    () =>
      ofType(week({ profile: { focus: 'plus de vélo cette semaine' } }), 'BIKE').length >
      ofType(week(), 'BIKE').length,
  ],
  [
    'Demande : pas de natation',
    () => ofType(week({ profile: { focus: 'pas de natation' } }), 'SWIM').length === 0,
  ],
  [
    'Demande : semaine légère',
    () => load(week({ profile: { focus: 'semaine légère' } })) < load(week()),
  ],
  [
    'Demande : pas de renfo',
    () => ofType(week({ profile: { focus: 'no strength this week' } }), 'STRENGTH').length === 0,
  ],
  [
    'Heure du coucher',
    () =>
      hard(
        week({
          gate: structured({}, { earliestStart: '06:00', latestEnd: '22:00' }),
          profile: { bedtimeMin: 21 * 60 + 30 },
        }),
      ).every(
        (s) => s.startTime !== null && minutes(s.startTime)! + s.durationMin <= 21 * 60 + 30 - 120,
      ),
  ],
];

describe('every profile setting changes the week the way it asks', () => {
  it.each(CASES)('%s', (_, answered) => {
    expect(answered()).toBe(true);
  });

  it('counts the settings answered', () => {
    const answered = CASES.filter(([, check]) => check()).length;
    // Printed for the bench: ADR-202 reports the count before and after.
    console.info(`[profile-coverage] ${answered}/${CASES.length}`);
    expect(answered).toBe(CASES.length);
  });
});

describe('a knee coming back (ADR-212)', () => {
  const quietKnee = [{ ...knee[0], severity: 0, functionalImpact: 'NONE' }];
  const runner = (zones: typeof knee) =>
    week({ gate: { trainingZones: zones, practicedSports: ['run'], declaredSessionsPerWeek: 4 } });

  it('runs one hard session at threshold or under, and no run past 90 minutes', () => {
    const runs = ofType(runner(quietKnee), 'RUN');
    const hardRuns = hard(runs);
    expect(hardRuns).toHaveLength(1);
    expect(['TEMPO', 'THRESHOLD']).toContain(hardRuns[0].intensity);
    expect(runs.every((s) => s.durationMin <= 90)).toBe(true);
  });

  it('keeps every run easy while the knee still hurts', () => {
    expect(hard(ofType(runner(knee), 'RUN'))).toHaveLength(0);
  });
});

describe('the words of a week with no key session', () => {
  it('never tells an easy session it absorbs key sessions that are not there', () => {
    const sessions = week({
      gate: { trainingZones: knee, practicedSports: ['run'], declaredSessionsPerWeek: 3 },
    });
    expect(hard(sessions)).toHaveLength(0);
    expect(sessions.some((s) => s.rationale.includes('séances clés'))).toBe(false);
  });
});

describe('a declared zone and the snapshot’s copy of it (ADR-212, prod 2026-12-19)', () => {
  it('reads the athlete’s own 0/10 over an inferred 0.2 on the same knee', () => {
    const declared = [{ ...knee[0], side: 'LEFT', severity: 0, functionalImpact: 'NONE' }];
    const sessions = week({
      gate: {
        practicedSports: ['run'],
        declaredSessionsPerWeek: 4,
        trainingZones: declared,
        physicalHealth: physicalHealthData({
          aggregateTrainingCapacity: 'REDUCED',
          conditions: [
            {
              conditionId: 'knee',
              type: 'PAIN',
              label: 'Douleur Genou',
              bodyRegion: 'Genou',
              side: 'LEFT',
              status: 'ACTIVE',
              severity: 0.2,
              functionalCapacity: 'REDUCED',
              affectsTraining: true,
              confidence: 0.95,
            },
          ] as never,
        }),
      },
    });
    const hardRuns = hard(ofType(sessions, 'RUN'));
    expect(hardRuns).toHaveLength(1);
    expect(['TEMPO', 'THRESHOLD']).toContain(hardRuns[0].intensity);
  });
});

describe('a long session the week cannot make long (ADR-212)', () => {
  it('is never called « Sortie longue » under an hour of running', () => {
    for (const reducedDays of [7, 4, 0]) {
      const sessions = week({
        gate: {
          practicedSports: ['run'],
          declaredSessionsPerWeek: 4,
          restrictions: reducedDays
            ? [
                {
                  startDate: dateOf(0),
                  endDate: dateOf(reducedDays - 1),
                  trainingConstraint: 'REDUCED',
                  allowedDisciplines: [],
                } as never,
              ]
            : [],
        },
      });
      const longs = sessions.filter((s) => s.title.includes('Sortie longue'));
      expect(
        longs.every((s) => s.durationMin >= 60),
        `${reducedDays} reduced days`,
      ).toBe(true);
    }
  });
});
