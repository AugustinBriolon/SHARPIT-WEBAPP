import { describe, expect, it } from 'vitest';
import {
  impactAfterReading,
  zoneSeverityTrend,
  recurrenceCount,
  resolutionSuggested,
  statusChangeLabel,
  isMaintainedZone,
  overnightCheck,
  zoneStrategy,
  zoneStrategyWords,
  type FollowedZone,
} from './zone-follow-up';

const NOW = new Date('2026-10-05T12:00:00Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);

const PAIN: FollowedZone = {
  category: 'PAIN',
  status: 'ACTIVE',
  severity: 4,
  functionalImpact: null,
  affectsTraining: true,
  resolvedAt: null,
};

describe('zoneStrategy', () => {
  it('protects an open pain that still hurts, or anything limiting', () => {
    expect(zoneStrategy(PAIN, NOW)).toBe('protect');
    expect(zoneStrategy({ ...PAIN, status: 'MONITORING', severity: 6 }, NOW)).toBe('protect');
    expect(
      zoneStrategy(
        { ...PAIN, status: 'MONITORING', severity: 1, functionalImpact: 'LIMITING' },
        NOW,
      ),
    ).toBe('protect');
  });

  it('loads progressively a zone under watch, or open but silent', () => {
    expect(zoneStrategy({ ...PAIN, status: 'MONITORING', severity: 2 }, NOW)).toBe('progressive');
    expect(zoneStrategy({ ...PAIN, severity: 0 }, NOW)).toBe('progressive');
    expect(zoneStrategy({ ...PAIN, severity: 3, functionalImpact: 'NONE' }, NOW)).toBe(
      'progressive',
    );
  });

  it('turns posture and mobility into targets', () => {
    expect(zoneStrategy({ ...PAIN, category: 'POSTURE', severity: 5 }, NOW)).toBe('correct');
    expect(zoneStrategy({ ...PAIN, category: 'MOBILITY' }, NOW)).toBe('correct');
  });

  it('watches a pain resolved less than six weeks ago, then forgets it', () => {
    const resolved = { ...PAIN, status: 'RESOLVED' };
    expect(zoneStrategy({ ...resolved, resolvedAt: daysAgo(10) }, NOW)).toBe('relapse_watch');
    expect(zoneStrategy({ ...resolved, resolvedAt: daysAgo(60) }, NOW)).toBe('none');
    expect(zoneStrategy({ ...resolved, category: 'POSTURE', resolvedAt: daysAgo(5) }, NOW)).toBe(
      'none',
    );
  });

  it('ignores a zone the athlete keeps out of training', () => {
    expect(zoneStrategy({ ...PAIN, affectsTraining: false }, NOW)).toBe('none');
  });
});

describe('resolutionSuggested', () => {
  const zeros = (...days: number[]) => days.map((day) => ({ date: daysAgo(day), severity: 0 }));

  it('asks once three quiet readings cover the tissue window (ADR-180)', () => {
    // A pain the words do not place: the three weeks of a joint.
    expect(resolutionSuggested({ ...PAIN, checkins: zeros(1, 8, 22) }, NOW)).toBe(true);
    expect(resolutionSuggested({ ...PAIN, checkins: zeros(1, 8, 15) }, NOW)).toBe(false);
    // Two readings prove little: one NRS reading moves by about 2 points on its own.
    expect(resolutionSuggested({ ...PAIN, checkins: zeros(1, 30) }, NOW)).toBe(false);
  });

  it('waits six weeks for a tendon or a sprain, longer after a severe episode', () => {
    const achilles = { ...PAIN, title: 'Tendon d’Achille gauche', bodyPart: 'Cheville' };
    expect(resolutionSuggested({ ...achilles, checkins: zeros(1, 15, 30) }, NOW)).toBe(false);
    expect(resolutionSuggested({ ...achilles, checkins: zeros(1, 20, 43) }, NOW)).toBe(true);
    const hamstring = { ...PAIN, title: 'Ischio droit', checkins: zeros(1, 12, 25) };
    expect(resolutionSuggested(hamstring, NOW)).toBe(true);
    // Once at 7/10: half as long again.
    const severe = {
      ...hamstring,
      checkins: [...zeros(1, 12, 25), { date: daysAgo(40), severity: 7 }],
    };
    expect(resolutionSuggested(severe, NOW)).toBe(false);
  });

  it('closes a bone stress injury only on pain-free readings', () => {
    const bone = { ...PAIN, category: 'INJURY', title: 'Fracture de fatigue du tibia' };
    const faint = [1, 10, 30].map((day) => ({ date: daysAgo(day), severity: 1 }));
    expect(resolutionSuggested({ ...bone, checkins: faint }, NOW)).toBe(false);
    expect(resolutionSuggested({ ...bone, checkins: zeros(1, 10, 30) }, NOW)).toBe(true);
  });

  it('waits while the quiet run is short, recent or broken', () => {
    expect(resolutionSuggested({ ...PAIN, checkins: zeros(20) }, NOW)).toBe(false);
    expect(resolutionSuggested({ ...PAIN, checkins: zeros(1, 6) }, NOW)).toBe(false);
    expect(
      resolutionSuggested(
        { ...PAIN, checkins: [...zeros(1, 5), { date: daysAgo(9), severity: 2 }, ...zeros(20)] },
        NOW,
      ),
    ).toBe(false);
  });

  it('asks after three weeks of faint readings on a zone that limits nothing', () => {
    const faint = (...days: number[]) => days.map((day) => ({ date: daysAgo(day), severity: 2 }));
    const eased = { ...PAIN, functionalImpact: 'MILD' };
    expect(resolutionSuggested({ ...eased, checkins: faint(1, 4, 9, 15, 22) }, NOW)).toBe(true);
    expect(resolutionSuggested({ ...eased, checkins: faint(1, 8, 15) }, NOW)).toBe(false);
    expect(
      resolutionSuggested(
        { ...eased, checkins: [...faint(1, 8), { date: daysAgo(12), severity: 4 }, ...faint(25)] },
        NOW,
      ),
    ).toBe(false);
    expect(
      resolutionSuggested({ ...eased, functionalImpact: 'MODERATE', checkins: faint(1, 22) }, NOW),
    ).toBe(false);
  });

  it('lets a faint reading without an impact lift the one said weeks ago', () => {
    expect(impactAfterReading('LIMITING', 2)).toBe('MILD');
    expect(impactAfterReading('MODERATE', 0)).toBe('MILD');
    expect(impactAfterReading('NONE', 1)).toBeUndefined();
    expect(impactAfterReading('LIMITING', 5)).toBeUndefined();
    expect(impactAfterReading(null, 2)).toBeUndefined();
  });

  it('loads progressively a faint pain that left once warm, never a strong one (ADR-267)', () => {
    const left = (severity: number) => ({
      ...PAIN,
      severity,
      functionalImpact: impactAfterReading('MODERATE', severity, 'GONE') ?? 'MODERATE',
      checkins: [{ date: NOW, severity, moment: 'WARM_UP' }],
    });
    expect(zoneStrategy(left(2), NOW)).toBe('progressive');
    expect(zoneStrategy(left(6), NOW)).toBe('protect');
    expect(impactAfterReading('MODERATE', 4, 'STAYED')).toBeUndefined();
  });

  it('skips status changes without a reading, and never asks for a resolved zone', () => {
    const checkins = [
      ...zeros(1, 10, 22),
      { date: daysAgo(3), severity: null, status: 'MONITORING' },
    ];
    expect(resolutionSuggested({ ...PAIN, checkins }, NOW)).toBe(true);
    expect(resolutionSuggested({ ...PAIN, status: 'RESOLVED', checkins }, NOW)).toBe(false);
  });
});

describe('recurrence', () => {
  it('counts each reopening of a resolved zone', () => {
    const change = (day: number, status: string) => ({
      date: daysAgo(day),
      severity: null,
      status,
    });
    expect(
      recurrenceCount([
        change(40, 'RESOLVED'),
        change(30, 'ACTIVE'),
        change(20, 'MONITORING'),
        change(15, 'ACTIVE'),
        change(10, 'RESOLVED'),
        change(2, 'ACTIVE'),
        { date: daysAgo(1), severity: 3 },
      ]),
    ).toBe(2);
  });

  it('names a reopening after resolution a relapse', () => {
    expect(statusChangeLabel('ACTIVE', 'RESOLVED')).toBe('Rechute');
    expect(statusChangeLabel('ACTIVE', 'MONITORING')).toBe('Remise en cours');
    expect(statusChangeLabel('RESOLVED', 'ACTIVE')).toBe('Résolue');
  });
});

describe('relapse watch and bone stress (ADR-180)', () => {
  const resolved = (title: string, days: number, extra: Partial<FollowedZone> = {}) => ({
    ...PAIN,
    category: 'INJURY',
    title,
    status: 'RESOLVED',
    resolvedAt: daysAgo(days),
    ...extra,
  });

  it('watches each tissue for its own time after closing', () => {
    expect(zoneStrategy(resolved('Entorse de la cheville', 200), NOW)).toBe('relapse_watch');
    expect(zoneStrategy(resolved('Tendinopathie d’Achille', 150), NOW)).toBe('relapse_watch');
    expect(zoneStrategy(resolved('Élongation du mollet', 70), NOW)).toBe('none');
    expect(zoneStrategy(resolved('Douleur au dos', 50), NOW)).toBe('none');
  });

  it('protects a bone stress injury at any pain', () => {
    const bone = { ...PAIN, category: 'INJURY', title: 'Fracture de fatigue du métatarse' };
    expect(zoneStrategy({ ...bone, severity: 1, functionalImpact: 'NONE' }, NOW)).toBe('protect');
    expect(zoneStrategy({ ...bone, severity: 0 }, NOW)).toBe('progressive');
  });
});

describe('zoneSeverityTrend', () => {
  const readings = (...values: Array<number | null>) => values.map((severity) => ({ severity }));

  it('reads the direction of several readings, newest first', () => {
    expect(zoneSeverityTrend(readings(2, 3, 4, 5))).toBe('improving');
    expect(zoneSeverityTrend(readings(6, 5, 4, 3))).toBe('worsening');
  });

  it('does not flip on one bad morning', () => {
    expect(zoneSeverityTrend(readings(4, 3, 4, 3, 4))).toBe('stable');
    // The last two alone would read « en aggravation ».
    expect(zoneSeverityTrend(readings(3, 2, 2, 4, 5))).toBe('improving');
  });

  it('needs a real change for this athlete, not one point', () => {
    // 4 → 5 is inside the noise of one reading.
    expect(zoneSeverityTrend(readings(5, 5, 4, 4))).toBe('stable');
    // Started at 8: 30 % is 2.4, so a drop of 2 is not yet « mieux ».
    expect(zoneSeverityTrend(readings(6, 7, 8, 8, 8))).toBe('stable');
  });

  it('skips status changes and needs two readings', () => {
    expect(zoneSeverityTrend(readings(3, null, 5))).toBe('improving');
    expect(zoneSeverityTrend(readings(3))).toBeNull();
  });
});

describe('a posture or mobility zone that eased (ADR-178)', () => {
  const now = new Date('2026-12-04T08:00:00.000Z');
  const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
  const mobility = (over: Partial<FollowedZone> = {}): FollowedZone => ({
    category: 'MOBILITY',
    status: 'ACTIVE',
    severity: 4,
    affectsTraining: true,
    resolvedAt: null,
    checkins: [],
    ...over,
  });

  it('stays a target while it is still felt', () => {
    const zone = mobility({ checkins: [{ date: daysAgo(30), severity: 4 }] });
    expect(isMaintainedZone(zone, now)).toBe(false);
    expect(zoneStrategyWords(zone, now).label).toBe('À corriger');
  });

  it('moves to upkeep after four quiet weeks, and back at the first reading above', () => {
    const quiet = [
      { date: daysAgo(29), severity: 2 },
      { date: daysAgo(15), severity: 2 },
      { date: daysAgo(1), severity: 1 },
    ];
    const eased = mobility({ severity: 1, checkins: quiet });
    expect(isMaintainedZone(eased, now)).toBe(true);
    expect(zoneStrategy(eased, now)).toBe('correct');
    expect(zoneStrategyWords(eased, now).label).toBe('En entretien');

    const stiffAgain = mobility({ checkins: [...quiet, { date: daysAgo(0), severity: 5 }] });
    expect(isMaintainedZone(stiffAgain, now)).toBe(false);
  });

  it('is kept up as soon as the athlete puts it under watch', () => {
    expect(isMaintainedZone(mobility({ status: 'MONITORING' }), now)).toBe(true);
  });

  it('never applies to a pain', () => {
    expect(isMaintainedZone(mobility({ category: 'PAIN', status: 'MONITORING' }), now)).toBe(false);
  });
});

describe('the next-morning check (ADR-181)', () => {
  const pair = (evening: number, morning: number, hours = 14) => [
    { date: new Date(NOW.getTime() - hours * 3600 * 1000), severity: evening },
    { date: NOW, severity: morning },
  ];

  it('reads a pain that settled overnight, or one that rose', () => {
    expect(overnightCheck(pair(5, 3))).toBe('settled');
    expect(overnightCheck(pair(4, 4))).toBe('settled');
    expect(overnightCheck(pair(3, 5))).toBe('rose');
    expect(overnightCheck(pair(3, 4))).toBeNull();
    // Two readings a week apart are not an evening and its morning.
    expect(overnightCheck(pair(5, 3, 7 * 24))).toBeNull();
  });

  it('loads progressively a zone at 3 to 5/10 that settled overnight', () => {
    const settled = { ...PAIN, severity: 5, functionalImpact: 'MILD', checkins: pair(5, 5) };
    expect(zoneStrategy(settled, NOW)).toBe('progressive');
    // Without the morning answer, 5 still protects.
    expect(zoneStrategy({ ...settled, checkins: [] }, NOW)).toBe('protect');
  });

  it('protects a zone whose pain rose overnight, and anything at 6 or more', () => {
    expect(
      zoneStrategy({ ...PAIN, severity: 4, functionalImpact: 'NONE', checkins: pair(2, 4) }, NOW),
    ).toBe('protect');
    expect(zoneStrategy({ ...PAIN, severity: 6, checkins: pair(7, 6) }, NOW)).toBe('protect');
  });
});
