import { describe, expect, it } from 'vitest';
import type { CatalogBodyPart } from '@sharpit/app/lib/physical-health/sensitive-zones';
import { chooseEvenings, offersFewer, type EveningSession, type EveningWord } from './choose';
import { projectEvenings, type EveningInputs } from './evenings-v1';
import { EVENING_FOCUSES, eveningRoutine, routineSeconds } from './routine';
import {
  defaultEveningSettings,
  EVENING_MINUTES,
  eveningSettingsPatchSchema,
  hasEvenings,
  readEveningSettings,
  startBeforeBed,
  type EveningSettings,
} from './settings';

/** Monday 4 to Sunday 10 January 2027. */
const WEEK = ['04', '05', '06', '07', '08', '09', '10'].map((day) => `2027-01-${day}`);
const [MON, TUE, WED, THU, FRI, SAT] = WEEK as [string, string, string, string, string, string];

const session = (
  dayId: string,
  type: string,
  intensity: string | null,
  minutes: number,
): EveningSession => ({ dayId, type, intensity, minutes });
const TYPICAL = [
  session(MON, 'STRENGTH', 'ENDURANCE', 45),
  session(TUE, 'RUN', 'THRESHOLD', 50),
  session(WED, 'SWIM', 'RECOVERY', 45),
  session(THU, 'STRENGTH', 'ENDURANCE', 45),
  session(FRI, 'BIKE', 'ENDURANCE', 90),
  session(SAT, 'RUN', 'ENDURANCE', 45),
];
const settings = (over: Partial<EveningSettings> = {}): EveningSettings => ({
  ...defaultEveningSettings('2026-12-01', 2),
  ...over,
});
const word = (day: string, status: EveningWord['status'], over = {}): EveningWord => ({
  day,
  status,
  startMin: null,
  minutes: null,
  focus: null,
  ...over,
});
const days = (...args: Parameters<typeof chooseEvenings>) =>
  chooseEvenings(...args).map(({ dayId }) => dayId);

function generator(seed: number) {
  let state = seed;
  return (max: number) => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return Math.floor((state / 2_147_483_648) * (max + 1));
  };
}

describe('chooseEvenings', () => {
  it('takes the evenings after the hardest and the longest endurance', () => {
    expect(days(WEEK, settings(), TYPICAL, [])).toEqual([TUE, FRI]);
  });

  it('follows a session that moves, and lets go of one cancelled', () => {
    const later = TYPICAL.map((one) => (one.dayId === TUE ? { ...one, dayId: WED } : one));
    expect(days(WEEK, settings(), later, [])).toEqual([WED, FRI]);
    const without = TYPICAL.filter((one) => one.dayId !== TUE);
    expect(days(WEEK, settings(), without, [])).toEqual([WED, FRI]);
  });

  it('keeps what the athlete said: one added counts, one taken away stays away', () => {
    expect(days(WEEK, settings(), TYPICAL, [word(SAT, 'PLANNED')])).toEqual([TUE, SAT]);
    expect(days(WEEK, settings(), TYPICAL, [word(TUE, 'REMOVED')])).toEqual([WED, FRI]);
  });

  it('holds only the chosen days when the athlete picks them', () => {
    const own = settings({ mode: 'MANUAL', weekdays: [1, 0] });
    expect(days(WEEK, own, TYPICAL, [])).toEqual([MON, '2027-01-10']);
    expect(days(WEEK, settings({ perWeek: 0 }), TYPICAL, [])).toEqual([]);
  });

  it('never goes back before the day it began', () => {
    expect(days(WEEK, settings({ since: WED }), TYPICAL, [])).toEqual([WED, FRI]);
  });

  it('holds its rules over ten thousand drawn weeks', () => {
    const next = generator(268);
    const types = ['RUN', 'BIKE', 'SWIM', 'HIKE', 'STRENGTH'];
    const efforts = ['RECOVERY', 'ENDURANCE', 'TEMPO', 'THRESHOLD', 'VO2MAX', null];
    for (let round = 0; round < 10_000; round += 1) {
      const drawn = WEEK.flatMap((day) =>
        next(2) > 0
          ? [session(day, types[next(4)]!, efforts[next(5)] ?? null, 20 + next(160))]
          : [],
      );
      const asked = settings({ perWeek: next(4) });
      const words = next(3) === 0 ? [word(WEEK[next(6)]!, next(1) ? 'PLANNED' : 'REMOVED')] : [];
      const chosen = chooseEvenings(WEEK, asked, drawn, words);
      const auto = chosen.filter(({ origin }) => origin === 'AUTO').map(({ dayId }) => dayId);
      const all = chosen.map(({ dayId }) => WEEK.indexOf(dayId));
      // Only after endurance, never beside another evening, never more than asked.
      expect(auto.every((day) => drawn.some((s) => s.dayId === day && s.type !== 'STRENGTH'))).toBe(
        true,
      );
      expect(all.every((day, index) => index === 0 || day - all[index - 1]! > 1)).toBe(true);
      expect(chosen.length).toBeLessThanOrEqual(Math.max(asked.perWeek, words.length));
      expect(
        chosen.some(({ dayId }) => words.some((w) => w.day === dayId && w.status === 'REMOVED')),
      ).toBe(false);
    }
  });
});

describe('offersFewer', () => {
  const left = { origin: 'AUTO' as const, isDone: false };

  it('asks after three left aside in a row, and not again for three weeks', () => {
    expect(offersFewer(settings(), [left, left, left], FRI)).toBe(true);
    expect(offersFewer(settings(), [left, left], FRI)).toBe(false);
    expect(offersFewer(settings(), [left, left, { ...left, isDone: true }], FRI)).toBe(false);
    expect(offersFewer(settings({ fewerAskedOn: MON }), [left, left, left], FRI)).toBe(false);
    expect(offersFewer(settings({ fewerAskedOn: '2026-12-10' }), [left, left, left], FRI)).toBe(
      true,
    );
  });
});

describe('eveningRoutine', () => {
  const places: CatalogBodyPart[] = [
    'upper legs',
    'lower legs',
    'back',
    'waist',
    'chest',
    'shoulders',
  ];

  it('fills twelve minutes for the legs and ends on the back', () => {
    const moves = eveningRoutine('legs', 12, new Set(), 'fr');
    expect(moves.map(({ key }) => key)).toEqual([
      'hip-flexor-stretch',
      'seated-hamstring-stretch',
      'calf-stretch',
      'ninety-ninety',
      'child-pose',
    ]);
    expect(Math.round(routineSeconds(moves) / 60)).toBe(12);
  });

  it('holds its length and spares what hurts, whatever is asked', () => {
    for (const focus of EVENING_FOCUSES) {
      for (const minutes of EVENING_MINUTES) {
        for (const spared of [null, ...places]) {
          const moves = eveningRoutine(focus, minutes, new Set(spared ? [spared] : []), 'en');
          const seconds = routineSeconds(moves);
          expect(new Set(moves.map(({ key }) => key)).size).toBe(moves.length);
          expect(seconds).toBeLessThanOrEqual(minutes * 60 + 30);
          // A place to spare takes the length it must: an evening still is one.
          expect(seconds).toBeGreaterThanOrEqual(spared ? 300 : (minutes - 3) * 60);
        }
      }
    }
  });

  it('never stretches a place to spare', () => {
    const moves = eveningRoutine('legs', 12, new Set<CatalogBodyPart>(['upper legs']), 'fr');
    const names = moves.map(({ key }) => key);
    expect(names).not.toContain('seated-hamstring-stretch');
    expect(names).not.toContain('ninety-ninety');
    expect(names).toContain('calf-stretch');
    expect(eveningRoutine('whole', 12, new Set(places), 'fr')).toEqual([]);
  });
});

describe('settings', () => {
  it('is on for who stretches, until they say otherwise', () => {
    expect(hasEvenings(null, ['run', 'stretching'])).toBe(true);
    expect(hasEvenings(null, ['run', 'mobility'])).toBe(false);
    expect(hasEvenings(settings({ perWeek: 0 }), ['stretching'])).toBe(false);
    expect(hasEvenings(settings({ mode: 'MANUAL', weekdays: [2] }), [])).toBe(true);
  });

  it('starts an hour and a quarter before bed, in the evening', () => {
    expect(startBeforeBed(null)).toBe(21 * 60 + 30);
    expect(startBeforeBed(22 * 60 + 47)).toBe(21 * 60 + 30);
    expect(startBeforeBed(30)).toBe(22 * 60 + 30);
    expect(startBeforeBed(19 * 60 + 30)).toBe(19 * 60);
  });

  it('refuses what it does not know, and reads nothing from a broken column', () => {
    expect(eveningSettingsPatchSchema.safeParse({ perWeek: 9 }).success).toBe(false);
    expect(eveningSettingsPatchSchema.safeParse({ since: MON }).success).toBe(false);
    expect(readEveningSettings({ perWeek: 2 })).toBeNull();
  });
});

describe('projectEvenings', () => {
  const input = (over: Partial<EveningInputs> = {}): EveningInputs => ({
    settings: settings(),
    sports: ['stretching'],
    sessions: TYPICAL,
    words: [],
    endsAt: new Map(),
    bedtimeMin: null,
    spared: new Set(),
    today: MON,
    locale: 'fr',
    ...over,
  });

  it('says what each evening is for', () => {
    const week = projectEvenings([WEEK], input());
    expect(week.evenings.map(({ dayId, title, reason }) => [dayId, title, reason])).toEqual([
      [TUE, 'Tes jambes, en douceur', 'après ton seuil'],
      [FRI, 'Tes hanches, en douceur', 'après ta sortie longue'],
    ]);
    expect(week.settings).toMatchObject({ isOn: true, startMin: 1290, followsBedtime: true });
  });

  it('waits for a late session to end', () => {
    const week = projectEvenings([WEEK], input({ endsAt: new Map([[TUE, 21 * 60 + 5]]) }));
    expect(week.evenings[0]?.startMin).toBe(22 * 60);
  });

  it('shows one done, and never one gone by', () => {
    const words = [word(TUE, 'DONE', { focus: 'back', minutes: 8 })];
    const week = projectEvenings([WEEK], input({ today: SAT, words }));
    expect(week.evenings).toHaveLength(1);
    expect(week.evenings[0]).toMatchObject({ dayId: TUE, isDone: true, focus: 'back', minutes: 8 });
  });
});
