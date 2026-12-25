import { describe, expect, it } from 'vitest';
import { englishDeep } from '@sharpit/server/lib/locale/translate-copy';
import { isHardEffort, offPlanChoice, type OffPlan, type OffPlanEffort } from './off-plan';

const run: OffPlanEffort = { type: 'RUN', sport: 'running', minutes: 26, load: 33 };
const football: OffPlanEffort = { type: 'OTHER', sport: 'soccer', minutes: 30, load: 30 };
const swim: OffPlanEffort = { type: 'SWIM', sport: null, minutes: 40, load: 30 };
const day = (today: OffPlanEffort[], yesterday: OffPlanEffort[] = []): OffPlan => ({
  today,
  yesterday,
  usualDay: 47,
});

const strength = { type: 'STRENGTH', intensity: 'ENDURANCE' } as const;
const easyRun = { type: 'RUN', intensity: 'ENDURANCE' } as const;
const hardRide = { type: 'BIKE', intensity: 'THRESHOLD' } as const;

describe('what an effort beside the plan leaves of a session', () => {
  it('spares the strength session after a run and a football match (25 December)', () => {
    const choice = offPlanChoice(strength, day([run, football]));
    expect(choice).toEqual({
      lever: 'REST',
      why: 'Déjà 26 min de course et 30 min de foot dans la journée. Garde un renfo court et léger, ou laisse-le.',
    });
  });

  it('eases it after the run alone, and says why the legs count', () => {
    expect(offPlanChoice(strength, day([run]))).toMatchObject({
      lever: 'EASE',
      why: expect.stringContaining('tes jambes ont travaillé'),
    });
    expect(offPlanChoice(strength, day([swim]))?.why).not.toContain('jambes');
  });

  it('takes the hard work out of a ride the same day', () => {
    expect(offPlanChoice(hardRide, day([football]))).toMatchObject({ lever: 'EASE' });
  });

  it('keeps two hard days from following each other, and leaves an easy one', () => {
    expect(isHardEffort(run)).toBe(true);
    expect(offPlanChoice(hardRide, day([], [run]))).toMatchObject({ lever: 'EASE' });
    expect(offPlanChoice(easyRun, day([], [run]))).toBeNull();
    expect(offPlanChoice(hardRide, day([], [swim]))).toBeNull();
  });

  it('remembers a long hike or a match the day after', () => {
    const hike = { type: 'HIKE', sport: null, minutes: 240, load: 150 } as const;
    expect(offPlanChoice(hardRide, day([], [hike]))).toMatchObject({ lever: 'EASE' });
    expect(offPlanChoice(strength, day([], [{ ...football, load: 45 }]))?.why).toContain('Hier');
    expect(offPlanChoice(strength, day([], [swim]))).toBeNull();
  });

  it('leaves the day whole after next to nothing', () => {
    expect(offPlanChoice(strength, day([{ ...run, minutes: 15, load: 12 }]))).toBeNull();
    expect(offPlanChoice(strength, day([]))).toBeNull();
  });

  it('reads « a lot » against the athlete’s own days', () => {
    expect(offPlanChoice(strength, { ...day([run, football]), usualDay: 140 })).toBeNull();
  });

  it('takes a stroll for nothing and a long walk for something', () => {
    const walk = { type: 'HIKE', sport: null, minutes: 35, load: 26 } as const;
    expect(offPlanChoice(strength, day([walk]))).toBeNull();
    expect(offPlanChoice(strength, day([{ ...walk, minutes: 90, load: 60 }]))).not.toBeNull();
  });

  it('says it in English, sport included', () => {
    const ride = { type: 'BIKE', sport: null, minutes: 40, load: 20 } as const;
    expect(englishDeep(offPlanChoice(strength, day([ride, football]))!.why)).toContain(
      '40 min of cycling and 30 min of football',
    );
    expect(englishDeep(offPlanChoice(strength, day([football, ride]))!.why)).toContain(
      '30 min of football and 40 min of cycling',
    );
    const cases = [
      offPlanChoice(strength, day([run, football])),
      offPlanChoice(strength, day([run])),
      offPlanChoice(strength, day([swim])),
      offPlanChoice(hardRide, day([football])),
      offPlanChoice(easyRun, day([run])),
      offPlanChoice(easyRun, day([run, football])),
      offPlanChoice(hardRide, day([], [run])),
      offPlanChoice(strength, day([], [run])),
      offPlanChoice(hardRide, day([], [{ ...run, minutes: 150, load: 130 }])),
    ].map((choice) => englishDeep(choice!.why));
    expect(cases[0]).toContain('26 min of running and 30 min of football');
    expect(cases.filter((why) => /[éèà]|\b(?:Déjà|Garde|sortie|séries|foot)\b/.test(why))).toEqual(
      [],
    );
  });
});
