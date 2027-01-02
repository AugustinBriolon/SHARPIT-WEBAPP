import { describe, expect, it } from 'vitest';
import { projectSensitiveZones, zoneTimeline, type ZoneNote } from './sensitive-zones-v1';

const NOW = new Date('2026-10-05T12:00:00Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);

const checkin = (
  id: string,
  day: number,
  fields: { severity?: number | null; status?: string | null; functionalImpact?: string | null },
) => ({
  id,
  date: daysAgo(day),
  createdAt: daysAgo(day),
  severity: fields.severity ?? null,
  comment: null,
  functionalImpact: fields.functionalImpact ?? null,
  status: fields.status ?? null,
});

const note = (overrides: Partial<ZoneNote>): ZoneNote => ({
  id: 'n1',
  category: 'PAIN',
  status: 'ACTIVE',
  title: 'Tendon du biceps fémoral',
  bodyPart: 'Genou',
  side: 'NA',
  severity: 0,
  functionalImpact: null,
  description: null,
  affectsTraining: true,
  startDate: daysAgo(120),
  resolvedAt: null,
  checkins: [],
  ...overrides,
});

const RUN = { id: 's1', date: daysAgo(-2), type: 'RUN', title: 'Footing', completed: false };

describe('projectSensitiveZones', () => {
  it('proposes closing a silent pain and stops flagging the runs it no longer constrains', () => {
    const silent = note({
      // A tendon: three quiet readings over six weeks (ADR-180).
      checkins: [
        checkin('c1', 2, { severity: 0 }),
        checkin('c2', 20, { severity: 0 }),
        checkin('c3', 44, { severity: 0 }),
      ],
    });
    const [zone] = projectSensitiveZones({ notes: [silent], sessions: [RUN], now: NOW }).zones;
    expect(zone).toMatchObject({
      strategy: 'progressive',
      strategyLabel: 'Reprise progressive',
      resolutionSuggested: true,
      upcomingSessionsLoading: 0,
      bodyPartRecognized: true,
      sideLabel: null,
    });
  });

  it('counts the upcoming sessions loading a zone still protected', () => {
    const hurting = note({ severity: 6, functionalImpact: 'LIMITING' });
    const [zone] = projectSensitiveZones({ notes: [hurting], sessions: [RUN], now: NOW }).zones;
    expect(zone).toMatchObject({
      strategy: 'protect',
      upcomingSessionsLoading: 1,
      functionalImpactLabel: 'Limite l’entraînement',
    });
  });

  it('lists open zones by strategy, resolved ones last, and offers the body parts', () => {
    const result = projectSensitiveZones({
      notes: [
        note({ id: 'resolved', status: 'RESOLVED', resolvedAt: daysAgo(100) }),
        note({ id: 'posture', category: 'POSTURE', bodyPart: 'Épaule', severity: 5 }),
        note({ id: 'pain', severity: 4 }),
      ],
      sessions: [],
      now: NOW,
    });
    expect(result.zones.map((zone) => zone.id)).toEqual(['pain', 'posture', 'resolved']);
    expect(result.bodyParts).toContain('Genou');
  });

  it('flags a free-text region the plan check cannot see', () => {
    const [zone] = projectSensitiveZones({
      notes: [note({ bodyPart: 'Plexus' })],
      sessions: [],
      now: NOW,
    }).zones;
    expect(zone?.bodyPartRecognized).toBe(false);
  });
});

describe('zoneTimeline', () => {
  it('reads readings and status changes newest first, a reopening as a relapse', () => {
    const timeline = zoneTimeline([
      checkin('a', 30, { severity: 4, functionalImpact: 'MODERATE' }),
      checkin('b', 20, { status: 'RESOLVED' }),
      checkin('c', 5, { status: 'ACTIVE' }),
      checkin('d', 4, { severity: 3 }),
    ]);
    expect(timeline.map((entry) => [entry.id, entry.kind, entry.label])).toEqual([
      ['d', 'reading', 'Douleur 3/10'],
      ['c', 'status', 'Rechute'],
      ['b', 'status', 'Résolue'],
      ['a', 'reading', 'Douleur 4/10'],
    ]);
  });
});

describe('said moments on the zone (ADR-214)', () => {
  const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);
  const said = (
    id: string,
    hours: number,
    severity: number,
    moment: string,
    activityId?: string,
  ) => ({
    id,
    date: hoursAgo(hours),
    createdAt: hoursAgo(hours),
    severity,
    comment: null,
    functionalImpact: null,
    status: null,
    moment,
    activityId: activityId ?? null,
    plannedSessionId: null,
  });
  const session = {
    id: 'a1',
    kind: 'activity' as const,
    title: 'Seuil 40 min',
    type: 'RUN',
    date: hoursAgo(14).toISOString(),
  };

  it('names the moment and the session of each reading, and offers the recent sessions', () => {
    const zones = projectSensitiveZones({
      notes: [note({ severity: 2, checkins: [said('c1', 14, 2, 'AFTER', 'a1')] })],
      sessions: [],
      now: NOW,
      recentSessions: [session],
    });
    expect(zones.recentSessions).toEqual([session]);
    expect(zones.zones[0]?.timeline[0]).toMatchObject({
      moment: 'AFTER',
      sessionTitle: 'Seuil 40 min',
    });
  });

  it('tells what became of a pain felt at the warm-up (ADR-267)', () => {
    const reading = { ...said('c1', 2, 2, 'WARM_UP'), course: 'GONE' };
    expect(zoneTimeline([reading])[0]).toMatchObject({ moment: 'WARM_UP', course: 'GONE' });
    expect(zoneTimeline([said('c2', 2, 2, 'REST')])[0]).toMatchObject({ course: null });
  });

  it('protects a zone whose morning rose after the session and says why', () => {
    const [zone] = projectSensitiveZones({
      notes: [
        note({ severity: 5, checkins: [said('c1', 14, 2, 'AFTER'), said('c2', 1, 5, 'WAKING')] }),
      ],
      sessions: [],
      now: NOW,
    }).zones;
    expect(zone).toMatchObject({ strategy: 'protect', alarm: 'overnight-rise', overnight: 'rose' });
  });

  it('protects a zone sore at rest and says why', () => {
    const [zone] = projectSensitiveZones({
      notes: [note({ severity: 4, checkins: [said('c1', 2, 4, 'REST')] })],
      sessions: [],
      now: NOW,
    }).zones;
    expect(zone).toMatchObject({ strategy: 'protect', alarm: 'at-rest' });
  });
});
