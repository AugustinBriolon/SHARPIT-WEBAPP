import { describe, expect, it } from 'vitest';
import { HEALTH_GROUND_CATALOG } from './catalog';
import {
  chooseHealthCheckIn,
  healthAdaptFocus,
  healthHoldOf,
  type StoredHealthCheckin,
} from './check-in';

const NOW = new Date('2026-12-27T18:00:00.000Z');
const ago = (days: number) => new Date(NOW.getTime() - days * 864e5);
const ground = (key: string, stage: string, saved = 100) => ({ key, stage, createdAt: ago(saved) });
const said = (groundKey: string, answer: string, days: number): StoredHealthCheckin => ({
  groundKey,
  answer,
  activityId: `s${days}`,
  updatedAt: ago(days),
});
const ask = (
  grounds: ReturnType<typeof ground>[],
  checkins: StoredHealthCheckin[] = [],
  isDemanding = false,
) => chooseHealthCheckIn({ grounds, checkins, activityId: 'now', isDemanding, locale: 'fr' });

const asthma = ground('asthma', 'controlled');
const diabetes = ground('diabetes', 'type1_stable');

describe('chooseHealthCheckIn', () => {
  it('asks about every condition but the cycle, with one calm answer and one to act on', () => {
    for (const { key, stages } of HEALTH_GROUND_CATALOG) {
      const asked = ask([ground(key, stages[0].id)]);
      if (key === 'menstrual_cycle') {
        expect(asked).toBeNull();
      } else {
        expect(asked?.answers, key).toHaveLength(3);
      }
    }
  });

  it('asks about one at a time, the one that spoke last first', () => {
    expect(ask([asthma, diabetes])?.key).toBe('asthma');
    expect(ask([asthma, diabetes], [said('diabetes', 'hypo', 2)])?.key).toBe('diabetes');
  });

  it('leaves a quiet condition alone until a demanding session', () => {
    const quiet = [1, 3, 5].map((days) => said('asthma', 'normal', days));
    expect(ask([asthma], quiet)).toBeNull();
    expect(ask([asthma], quiet, true)?.key).toBe('asthma');
    expect(ask([asthma], [said('asthma', 'short', 1), ...quiet])?.key).toBe('asthma');
  });

  it('keeps the answer in sight, with its advice when there is something to do', () => {
    const here = { ...said('asthma', 'wheezing', 0), activityId: 'now' };
    expect(ask([asthma], [here])).toMatchObject({ answered: 'wheezing' });
    expect(ask([asthma], [here])?.advice).toMatch(/médecin/);
    expect(ask([asthma], [{ ...here, answer: 'short' }])?.advice).toBeNull();
  });
});

describe('healthHoldOf', () => {
  const hold = (key: string, stage: string, checkins: StoredHealthCheckin[], saved = 100) =>
    healthHoldOf([ground(key, stage, saved)], checkins, NOW);

  it('keeps the plan easy two weeks after a sign, or until a better answer', () => {
    expect(hold('asthma', 'controlled', [said('asthma', 'wheezing', 3)])).toMatchObject({
      easyOnly: true,
      stopped: false,
    });
    expect(hold('asthma', 'controlled', [said('asthma', 'wheezing', 15)]).easyOnly).toBe(false);
    const better = [said('asthma', 'wheezing', 3), said('asthma', 'normal', 1)];
    expect(hold('asthma', 'controlled', better).easyOnly).toBe(false);
  });

  it('stops on a sign from the heart until the condition is saved again', () => {
    const sign = [said('cardiovascular', 'warning', 40)];
    expect(hold('cardiovascular', 'cleared', sign).stopped).toBe(true);
    expect(hold('cardiovascular', 'cleared', sign, 1).stopped).toBe(false);
    // Saying there is no medical advice yet is not one.
    expect(hold('cardiovascular', 'not_cleared', sign, 1).stopped).toBe(true);
  });

  it('takes out what the condition cannot bear', () => {
    const { limits } = hold('postpartum', 'over_12_weeks', [said('postpartum', 'leak', 1)]);
    expect(limits).toEqual({ noRun: true, noJumps: true });
  });
});

describe('healthAdaptFocus', () => {
  const focus = (answer: string, nextDemanding: boolean) =>
    healthAdaptFocus({
      key: 'asthma',
      answer,
      sessionName: 'ma course',
      nextDemanding,
      locale: 'fr',
    });

  it('waits for a demanding session when it is only a little', () => {
    expect(focus('normal', true)).toBeNull();
    expect(focus('short', false)).toBeNull();
    expect(focus('short', true)).toMatch(/Un peu court/);
    expect(focus('wheezing', false)).toMatch(/^Après ma course/);
  });
});
