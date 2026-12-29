import { ActivityType } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { projectV1Today, type V1TodaySource } from './today';

const origin = 'https://app.example';

function source(
  over: Partial<V1TodaySource> & { hero?: Partial<V1TodaySource['hero']> } = {},
): V1TodaySource {
  const { hero: heroOver, ...rest } = over;
  return {
    hasContent: true,
    emptyState: null,
    hero: {
      eyebrow: 'Ce matin',
      headline: 'Séance prévue',
      subline: 'Tenir',
      posture: 'steady',
      postureLabel: 'FEU VERT',
      focusPriority: 'Entraîne-toi — légèrement',
      actionLine: null,
      twinTrustStrip: {
        confidencePctRounded: 72,
        limitingCauseText: 'Sommeil',
        confidenceLabel: 'ESTIMATION PARTIELLE',
        limiterSignal: 'sleep_short',
      },
      reliability: {
        packTier: 'PARTIAL',
        visibleGaps: ['Baseline HRV partielle (moins de 14 j)'],
      },
      signalPreviews: [
        { key: 'sleep', scoreDisplay: '78', subtitle: 'Correct' },
        { key: 'recovery', scoreDisplay: '61', subtitle: null },
        { key: 'effort', scoreDisplay: '—', subtitle: null },
        { key: 'adaptation', scoreDisplay: '55', subtitle: null },
      ],
      ...heroOver,
    },
    header: { weather: { city: 'Lyon', tempC: 12, condition: 'Nuageux' } },
    actionRow: {
      daySummaryLines: [
        {
          id: 's1',
          kind: 'planned',
          primary: 'Seuil 40 min',
          secondary: 'Course',
          activityType: ActivityType.RUN,
          metrics: [{ label: 'Durée', value: '40', unit: 'min' }],
        },
      ],
    },
    ...rest,
  };
}

describe('projectV1Today', () => {
  it('projects a full hero without href or Tailwind classes', () => {
    const json = projectV1Today(source(), { trainingDayId: '2026-09-15', webOrigin: origin });
    expect(json.apiVersion).toBe(1);
    expect(json.trainingDayId).toBe('2026-09-15');
    expect(json.empty).toBeNull();
    expect(json.verdict).toEqual({
      eyebrow: 'Ce matin',
      headline: 'Séance prévue',
      subline: 'Tenir',
      posture: 'steady',
      confidencePct: 72,
      limitingCause: 'Sommeil',
      limiterSignal: 'sleep_short',
      limiterSignals: ['sleep_short'],
      limiterCountLabel: null,
      limiterChipLabels: { essential: [], expert: [] },
      limiterOverflowLabel: null,
      supportSignal: null,
      supportSignals: [],
      supportCountLabel: null,
      explanation: null,
      instruction: null,
      stateCode: null,
      showHeadline: false,
      vsYesterday: null,
      vsYesterdayLabel: null,
      vsYesterdayVerdictLabel: null,
      statusLabel: 'FEU VERT',
      actionLine: 'Entraîne-toi — légèrement',
      confidenceLabel: 'ESTIMATION PARTIELLE',
      packTier: 'PARTIAL',
      estimationGaps: ['Baseline HRV partielle (moins de 14 j)'],
    });
    expect(json.weather).toEqual({ city: 'Lyon', tempC: 12, condition: 'Nuageux' });
    expect(json.sessions).toEqual([
      {
        id: 's1',
        kind: 'planned',
        title: 'Seuil 40 min',
        subtitle: 'Course',
        metrics: [{ label: 'Durée', value: '40', unit: 'min' }],
        sport: 'Course',
        priority: true,
        plannedSessionId: null,
        isKey: false,
        rationale: null,
        strengthPrescription: null,
        brickLegs: null,
        brickTransitionsSec: null,
        brickGroupId: null,
        complianceScore: null,
      },
    ]);
    expect(json.signals.map((s) => s.key)).toEqual(['sleep', 'recovery']);
    expect(JSON.stringify(json)).not.toMatch(/href|bgClass|rounded-/);
  });

  // Callers: vitest. API: projectV1Today. User: implement Bevel gaps plan.
  it('adds a stress signal and day-score fields when provided (ADR-079)', () => {
    const json = projectV1Today(source(), {
      trainingDayId: '2026-09-15',
      webOrigin: origin,
      stress: { value: 62, asOf: '2026-09-15' },
      energyBank: {
        algorithmVersion: 'energy-bank-v1',
        value: 71,
        typicalBaseline: 68,
        asOfMinuteOfDay: 720,
        series: [{ minuteOfDay: 720, value: 71 }],
      },
      targetBand: {
        algorithmVersion: 'target-strain-v1',
        low: 6,
        high: 11,
        status: 'within',
      },
    });
    expect(json.signals.map((s) => s.key)).toEqual(['sleep', 'recovery', 'stress']);
    expect(json.stress?.value).toBe(62);
    expect(json.energyBank?.value).toBe(71);
    expect(json.targetBand?.status).toBe('within');
  });

  it('offers the handoff when the day is empty and sources are not connected', () => {
    const json = projectV1Today(
      source({
        hasContent: false,
        emptyState: {
          title: 'Données insuffisantes',
          description: 'SharpIt attend tes premières données.',
          action: { label: 'Ouvrir', href: '/moi' },
        },
      }),
      { trainingDayId: '2026-09-15', webOrigin: `${origin}/`, garminConnected: false },
    );
    expect(json.empty).toEqual({
      title: 'Pas encore de données',
      message:
        'Connecte tes sources pour que ton Twin lise ton sommeil, ta récupération et tes séances.',
      code: 'NO_CONTENT',
      webURL: 'https://app.example/settings/integrations',
      actionLabel: 'Connecter une source',
    });
    expect(json.verdict.headline).toBe('Pas encore de données');
  });

  it('keeps the Twin’s own message and drops the action once sources are connected', () => {
    const json = projectV1Today(
      source({
        hasContent: false,
        emptyState: { title: 'Données insuffisantes', description: 'SharpIt attend tes données.' },
      }),
      { trainingDayId: '2026-09-15', webOrigin: origin, garminConnected: true },
    );
    expect(json.empty).toEqual({
      title: 'Données insuffisantes',
      message: 'SharpIt attend tes données.',
      code: 'NO_CONTENT',
      webURL: 'https://app.example/settings/integrations',
      actionLabel: null,
    });
  });

  it('drops weather and sessions when absent', () => {
    const json = projectV1Today(
      source({ header: { weather: null }, actionRow: { daySummaryLines: [] } }),
      { trainingDayId: '2026-09-15', webOrigin: origin },
    );
    expect(json.weather).toBeNull();
    expect(json.sessions).toEqual([]);
  });
});

describe('projectV1Today · a brick under way', () => {
  it('sends each leg’s activity and notes, and the transitions, to the native client', () => {
    const [session] = projectV1Today(
      {
        ...source(),
        actionRow: {
          daySummaryLines: [
            {
              id: 'brick-1',
              kind: 'done',
              primary: 'Brick · Vélo → Course',
              secondary: '1h50 · 136 TSS · Transition 2 min 04',
              activityType: 'TRIATHLON',
              plannedSessionId: 'leg-bike',
              brickLegs: [
                {
                  id: 'leg-bike',
                  type: 'BIKE',
                  title: 'Vélo',
                  durationMin: 85,
                  completed: true,
                  activityId: 'act-bike',
                  actual: { durationSec: 4_815, load: 95, rpe: 6, feeling: 'Bonnes jambes' },
                },
                { id: 'leg-run', type: 'RUN', title: 'Course', durationMin: 30 },
              ],
              brickTransitionsSec: [null],
            },
          ],
        },
      },
      { trainingDayId: '2026-09-30', webOrigin: 'https://web.sharpit.app' },
    ).sessions;

    expect(session!.brickLegs).toEqual([
      {
        id: 'leg-bike',
        type: 'BIKE',
        title: 'Vélo',
        durationMin: 85,
        completed: true,
        activityId: 'act-bike',
        actual: { durationSec: 4_815, load: 95, rpe: 6, feeling: 'Bonnes jambes' },
      },
      {
        id: 'leg-run',
        type: 'RUN',
        title: 'Course',
        durationMin: 30,
        completed: false,
        activityId: null,
        actual: null,
      },
    ]);
    expect(session!.brickTransitionsSec).toEqual([null]);
    // Installed apps open a done line as an activity: the first done leg's, never the group.
    expect(session!.id).toBe('act-bike');
    // The group still addresses the brick as a whole — its evaluation, its analysis.
    expect(session!.brickGroupId).toBe('brick-1');
  });
});

describe('projectV1Today · the morning proposal', () => {
  const recalibration = {
    decisionId: 'd1',
    sessionId: 's1',
    sessionType: 'RUN',
    direction: 'DOWN' as const,
    changeSummary: 'Seuil 40 min → Endurance 35 min',
    why: 'Nuit courte et VFC sous ta plage',
    status: 'PRESENTED' as const,
    fromIntensity: 'THRESHOLD',
    toIntensity: 'ENDURANCE',
    fromDurationMin: 40,
    toDurationMin: 35,
    fromLoad: 60,
    toLoad: 35,
    fromDescription: '3×10 min au seuil',
    toDescription: 'Footing facile',
  };

  function withRecalibration(status: typeof recalibration.status | 'ACCEPTED') {
    const base = source();
    return source({
      actionRow: { ...base.actionRow, morningRecalibration: { ...recalibration, status } },
    });
  }

  it('sends the proposal while it waits for an answer, intensities in words', () => {
    const json = projectV1Today(withRecalibration('PRESENTED'), {
      trainingDayId: '2026-10-02',
      webOrigin: origin,
    });

    expect(json.morningProposal).toMatchObject({
      decisionId: 'd1',
      sessionId: 's1',
      direction: 'DOWN',
      from: { durationMin: 40, description: '3×10 min au seuil' },
      to: { durationMin: 35, description: 'Footing facile' },
    });
    expect(json.morningProposal?.checkInDone).toBe(true);
    expect(json.morningProposal?.from.intensityLabel).toBeTruthy();
    expect(json.morningProposal?.from.intensityLabel).not.toBe('THRESHOLD');
  });

  it('says when the check-in is still to do, so the card can invite to it', () => {
    const json = projectV1Today(withRecalibration('PRESENTED'), {
      trainingDayId: '2026-10-02',
      webOrigin: origin,
      morningCheckInDone: false,
    });
    expect(json.morningProposal?.checkInDone).toBe(false);
  });

  it('sends nothing once the athlete answered, or without a proposal', () => {
    const answered = projectV1Today(withRecalibration('ACCEPTED'), {
      trainingDayId: '2026-10-02',
      webOrigin: origin,
    });
    const none = projectV1Today(source(), { trainingDayId: '2026-10-02', webOrigin: origin });

    expect(answered.morningProposal).toBeNull();
    expect(none.morningProposal).toBeNull();
  });

  it('keeps the drawing and the lengths, each with the effort the day would reach', () => {
    const step = { seconds: 1_800, cost: 0.3, isWork: false };
    const json = projectV1Today(source(), {
      trainingDayId: '2026-10-02',
      webOrigin: origin,
      loadSoFar: 10,
      recalibration: {
        ...recalibration,
        shapes: { from: [step], to: [step] },
        advisedMin: 35,
        lengths: [
          { durationMin: 30, load: 25, summary: '40 → 30 min', steps: [step] },
          { durationMin: 35, load: null, summary: '40 → 35 min', steps: [step] },
        ],
      },
    });
    const proposal = json.morningProposal!;

    expect(proposal.shapes?.to).toHaveLength(1);
    expect(proposal.advisedMin).toBe(35);
    expect(proposal.lengths.map(({ durationMin }) => durationMin)).toEqual([30, 35]);
    expect(proposal.lengths[0]!.strain).toBeLessThan(proposal.from.strain!);
    expect(proposal.lengths[1]!.strain).toBeNull();
    expect(proposal.lengths[0]).not.toHaveProperty('load');
  });

  it('says what was decided once it is answered', () => {
    const read = (status: 'ACCEPTED' | 'REJECTED' | 'EXPIRED') =>
      projectV1Today(source(), {
        trainingDayId: '2026-10-02',
        webOrigin: origin,
        recalibration: { ...recalibration, status },
      }).morningAnswer;

    expect(read('ACCEPTED')).toMatchObject({ decisionId: 'd1', isAccepted: true });
    expect(read('REJECTED')?.isAccepted).toBe(false);
    expect(read('EXPIRED')).toBeNull();
  });
});
