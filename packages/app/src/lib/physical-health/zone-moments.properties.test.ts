import { describe, expect, it } from 'vitest';
import { sensitiveZonesFrom } from './sensitive-zones';
import {
  DURING_EFFORT_CEILING,
  OVERNIGHT_ACCEPTABLE_SEVERITY,
  OVERNIGHT_RISE,
  overnightCheck,
  zoneStrategy,
  type FollowedZone,
  type PainMoment,
  type ZoneCheckin,
} from './zone-follow-up';

/** ADR-214: the said moments of a reading, proved over drawn histories (deterministic seed). */

const NOW = new Date('2026-12-19T09:00:00Z');
const HOUR = 3_600_000;
const MOMENTS: readonly (PainMoment | null)[] = [
  'WAKING',
  'WARM_UP',
  'DURING',
  'AFTER',
  'REST',
  null,
];
const CASES = Number(process.env.PROPERTY_ZONES ?? 10_000);

function generator(seed: number) {
  let state = seed;
  return (max: number) => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state % (max + 1);
  };
}

type Draw = (max: number) => number;

function drawCheckins(next: Draw, withMoments: boolean): ZoneCheckin[] {
  const count = next(6) + 1;
  let hoursAgo = 24 * 20;
  return Array.from({ length: count }, () => {
    hoursAgo = Math.max(0, hoursAgo - (next(40) + 2));
    return {
      date: new Date(NOW.getTime() - hoursAgo * HOUR),
      severity: next(10),
      moment: withMoments ? MOMENTS[next(MOMENTS.length - 1)] : null,
    };
  });
}

function pain(checkins: ZoneCheckin[]): FollowedZone {
  const latest = [...checkins].sort((a, b) => +new Date(a.date) - +new Date(b.date)).at(-1);
  return {
    category: 'PAIN',
    status: 'ACTIVE',
    severity: latest?.severity ?? 0,
    functionalImpact: null,
    affectsTraining: true,
    resolvedAt: null,
    checkins,
    bodyPart: 'Genou',
    title: 'Douleur genou',
  };
}

/** ADR-181's rule, as it stood before moments: the oracle for readings that carry none. */
function clockOracle(checkins: readonly ZoneCheckin[]): 'settled' | 'rose' | null {
  const rated = [...checkins]
    .filter((c) => c.severity !== null)
    .sort((a, b) => +new Date(a.date) - +new Date(b.date));
  const [evening, morning] = rated.slice(-2);
  if (!evening || !morning) {
    return null;
  }
  const gap = +new Date(morning.date) - +new Date(evening.date);
  if (gap < 8 * HOUR || gap > 36 * HOUR) {
    return null;
  }
  const before = evening.severity ?? 0;
  const after = morning.severity ?? 0;
  if (after >= before + OVERNIGHT_RISE) {
    return 'rose';
  }
  return after <= before && after <= OVERNIGHT_ACCEPTABLE_SEVERITY ? 'settled' : null;
}

const RANK = { none: 0, relapse_watch: 0, correct: 0, progressive: 1, protect: 2 } as const;

describe('said moments — properties over drawn histories', () => {
  const next = generator(214);
  const plain = Array.from({ length: CASES }, () => drawCheckins(next, false));
  const said = Array.from({ length: CASES }, () => drawCheckins(next, true));

  it('readings without a moment keep the clock rule exactly', () => {
    const off = plain.filter((checkins) => overnightCheck(checkins) !== clockOracle(checkins));
    expect(off).toEqual([]);
  });

  it('a morning risen 2 points over the session before it is always protected', () => {
    const missed = said.filter((checkins) => {
      const sorted = [...checkins].sort((a, b) => +new Date(a.date) - +new Date(b.date));
      const morning = sorted.at(-1);
      if (morning?.moment !== 'WAKING') {
        return false;
      }
      const at = +new Date(morning.date);
      const session = [...sorted]
        .reverse()
        .find(
          (c) =>
            ['WARM_UP', 'DURING', 'AFTER'].includes(c.moment ?? '') &&
            at - +new Date(c.date) >= 4 * HOUR &&
            at - +new Date(c.date) <= 36 * HOUR,
        );
      const rose = session && (morning.severity ?? 0) >= (session.severity ?? 0) + OVERNIGHT_RISE;
      return rose && zoneStrategy(pain(checkins), NOW) !== 'protect';
    });
    expect(missed).toEqual([]);
  });

  it('pain above 5 during a session, said in the last three days, is always protected', () => {
    const missed = said.filter((checkins) => {
      const latest = [...checkins].sort((a, b) => +new Date(a.date) - +new Date(b.date)).at(-1);
      const recent = latest && NOW.getTime() - +new Date(latest.date) <= 72 * HOUR;
      return (
        recent &&
        ['WARM_UP', 'DURING'].includes(latest.moment ?? '') &&
        (latest.severity ?? 0) > DURING_EFFORT_CEILING &&
        zoneStrategy(pain(checkins), NOW) !== 'protect'
      );
    });
    expect(missed).toEqual([]);
  });

  it('a worse latest reading never eases the strategy', () => {
    const eased = said.filter((checkins) => {
      const sorted = [...checkins].sort((a, b) => +new Date(a.date) - +new Date(b.date));
      const latest = sorted.at(-1)!;
      if ((latest.severity ?? 0) >= 10) {
        return false;
      }
      const worse = [...sorted.slice(0, -1), { ...latest, severity: (latest.severity ?? 0) + 1 }];
      return RANK[zoneStrategy(pain(worse), NOW)] < RANK[zoneStrategy(pain(sorted), NOW)];
    });
    expect(eased).toEqual([]);
  });

  it('the Gate and the week engine protect exactly the zones the app protects', () => {
    const apart = [...plain, ...said].filter((checkins) => {
      const zone = pain(checkins);
      const app = zoneStrategy(zone, NOW) === 'protect';
      const gate = sensitiveZonesFrom([zone], NOW).length === 1;
      return app !== gate;
    });
    expect(apart).toEqual([]);
  });
});
