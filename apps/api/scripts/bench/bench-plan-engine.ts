/**
 * Replay bench for plan generation (ADR-201): the language model's recorded weeks against the
 * week engine's, on the same reconstructed athletes. No model call and no database: it reads an
 * anonymised corpus exported by `plan-corpus.sql`, and the model's « before » latency from the
 * production function metrics passed on the command line.
 *
 *   yarn api bench:plan --corpus corpus.json --before-p50 13390 --before-p95 16658 --before-n 13
 *
 * The « before » latency is `vercel metrics vercel.function_invocation.function_duration_ms -a p50|p95
 * --prod -s 30d -f 'route:"/api/v1/coach/plan"'`. `BENCH_DEBUG=1` prints every engine week.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { parseArgs } from 'node:util';
import { addDays, format, startOfWeek } from 'date-fns';
import type { ActivityType, PlanPhase, SessionIntensity } from '@prisma/client';
import { aiCostUsd } from '@sharpit/app/lib/admin/ai-cost';
import { chooseKeySessions } from '@sharpit/app/lib/planned-session/key-sessions';
import { normalizeAthletePracticedSports } from '@sharpit/app/lib/practiced-sports/catalog';
import type { GateContext, GateProposal, GateResult } from '@sharpit/app/lib/plan-gate/types';
import { evaluatePlan } from '@sharpit/server/lib/plan-gate/evaluate-plan';
import { PLAN_GATE_HIGH_INTENSITY } from '@sharpit/server/lib/plan-gate/high-intensity';
import { baseContext, decisionState } from '@sharpit/server/lib/plan-gate/test-fixtures';
import { normalizeTrainingAvailability } from '@sharpit/server/lib/training-availability/parse';
import {
  buildWeek,
  type EngineHistoryEntry,
  type WeekEngineInput,
} from '@sharpit/server/lib/coach/plan/week-engine/week-engine';

// ── Corpus ────────────────────────────────────────────────────────────────────

type Corpus = {
  athletes: {
    id: string;
    practicedSports: unknown;
    trainingAvailability: unknown;
    hasThresholds: boolean;
    locale: string | null;
  }[];
  stress: [string, string, number][];
  planned: [
    string,
    string,
    ActivityType,
    SessionIntensity | null,
    boolean,
    number | null,
    number | null,
  ][];
  travel: { a: string; s: string; e: string; c: string; d: string[] }[];
  planWeeks: [string, string, PlanPhase, number][];
  snapshots: {
    a: string;
    d: string;
    decision: Record<string, unknown> | null;
    physicalHealth: Record<string, unknown> | null;
    capacity: string | null;
  }[];
  runs: {
    a: string;
    at: string;
    s: [
      string,
      ActivityType,
      SessionIntensity | null,
      number | null,
      number | null,
      string,
      string | null,
    ][];
    u: [number | null, number | null, number | null, string | null] | null;
  }[];
};

type Week = {
  id: string;
  cohort: 'run' | 'history' | 'fixture';
  input: WeekEngineInput;
  /** The model's week, as recorded, for the weeks it wrote. */
  recorded?: Corpus['runs'][number];
};

const day = (date: Date) => format(date, 'yyyy-MM-dd');
const midday = (key: string) => new Date(`${key}T12:00:00.000Z`);
const localMidnight = (key: string) => new Date(`${key}T00:00:00`);

function contextFor(corpus: Corpus, athleteId: string, start: Date, now: Date): GateContext {
  const athlete = corpus.athletes.find((a) => a.id === athleteId)!;
  const startKey = day(start);
  const [snapshot] = corpus.snapshots
    .filter((s) => s.a === athleteId && s.d < startKey && s.d >= day(addDays(start, -10)))
    .sort((a, b) => b.d.localeCompare(a.d));
  const availability = normalizeTrainingAvailability(athlete.trainingAvailability);
  return {
    ...baseContext(),
    trainingDayId: startKey,
    // No reading in the ten days before: a neutral one, so the Gate neither forbids nor allows
    // more than a confident athlete would get.
    decision: snapshot?.decision
      ? ({ ...decisionState(), ...snapshot.decision } as GateContext['decision'])
      : decisionState(),
    physicalHealth: (snapshot?.physicalHealth ?? null) as GateContext['physicalHealth'],
    fatigueTrainingCapacity: (snapshot?.capacity ?? null) as GateContext['fatigueTrainingCapacity'],
    dailyTrainingStress: corpus.stress
      .filter(([a, d]) => a === athleteId && d < startKey)
      .map(([, d, load]) => ({ date: midday(d), load })),
    existingSessions: [],
    planWeeks: corpus.planWeeks
      .filter(([a]) => a === athleteId)
      .map(([, w, phase, targetLoad]) => ({ weekStart: localMidnight(w), phase, targetLoad })),
    athleteProfile: { hasThresholds: athlete.hasThresholds },
    practicedSports: normalizeAthletePracticedSports(athlete.practicedSports).sports,
    now,
    declaredSessionsPerWeek: availability.targetSessionsPerWeek,
    declaredWeekdays: availability.availableWeekdays,
    declaredWeek: availability,
    restrictions: corpus.travel
      .filter((t) => t.a === athleteId)
      .map((t) => ({
        startDate: t.s,
        endDate: t.e,
        trainingConstraint: t.c as never,
        allowedDisciplines: t.d as never,
      })),
    activityStatus: { status: 'active', untilDate: null },
    medicalClearanceOwed: false,
    strengthBestKg: {},
  };
}

function historyFor(corpus: Corpus, athleteId: string, start: Date): EngineHistoryEntry[] {
  return corpus.planned
    .filter(([a, d]) => a === athleteId && d < day(start))
    .map(([, date, type, intensity, completed]) => ({ date, type, intensity, completed }));
}

function engineInput(corpus: Corpus, athleteId: string, start: Date, now: Date): WeekEngineInput {
  const athlete = corpus.athletes.find((a) => a.id === athleteId)!;
  return {
    start,
    days: 7,
    gate: contextFor(corpus, athleteId, start, now),
    targetLoad: null,
    phase: null,
    races: [],
    history: historyFor(corpus, athleteId, start),
    locale: athlete.locale === 'en' ? 'en' : 'fr',
  };
}

/** The model's real weeks, then every week an athlete trained in the four before it. */
function realWeeks(corpus: Corpus): Week[] {
  const runs = corpus.runs.map((run, i): Week => {
    const start = localMidnight(run.s.map(([d]) => d).sort()[0]);
    return {
      id: `run-${i + 1}`,
      cohort: 'run',
      input: engineInput(corpus, run.a, start, new Date(run.at)),
      recorded: run,
    };
  });
  const lastMonday = startOfWeek(new Date('2026-12-14T12:00:00'), { weekStartsOn: 1 });
  const history: Week[] = [];
  for (const athlete of corpus.athletes) {
    const days = corpus.stress
      .filter(([a]) => a === athlete.id)
      .map(([, d]) => d)
      .sort();
    if (days.length === 0) {
      continue;
    }
    for (
      let monday = startOfWeek(addDays(localMidnight(days[0]), 7), { weekStartsOn: 1 });
      monday <= lastMonday;
      monday = addDays(monday, 7)
    ) {
      const from = day(addDays(monday, -28));
      const trained = days.filter((d) => d >= from && d < day(monday)).length;
      if (trained >= 3) {
        history.push({
          id: `${athlete.id}-${day(monday)}`,
          cohort: 'history',
          input: engineInput(corpus, athlete.id, monday, addDays(monday, 0.25)),
        });
      }
    }
  }
  return [...runs, ...history];
}

/** Situations the corpus is short of: one athlete each, three weeks each. */
function fixtureWeeks(): Week[] {
  const mondays = ['2026-07-20', '2026-09-14', '2026-11-02'].map(localMidnight);
  const stress = (start: Date, load: number, perWeek: number) =>
    Array.from({ length: 42 }, (_, i) => addDays(start, -42 + i))
      .filter((date) => (date.getDay() + 6) % 7 < perWeek)
      .map((date) => ({ date, load }));
  const scenarios: [string, (start: Date) => Partial<GateContext>, Partial<WeekEngineInput>][] = [
    [
      'cold-runner',
      () => ({ practicedSports: ['run'], declaredSessionsPerWeek: 3, declaredWeekdays: [2, 4, 6] }),
      {},
    ],
    [
      'triathlete-build',
      (s) => ({
        dailyTrainingStress: stress(s, 70, 6),
        planWeeks: [{ weekStart: s, phase: 'BUILD', targetLoad: 450 }],
      }),
      {},
    ],
    [
      'trip-no-bike',
      (s) => ({
        dailyTrainingStress: stress(s, 60, 5),
        restrictions: [
          {
            startDate: day(addDays(s, 2)),
            endDate: day(addDays(s, 4)),
            trainingConstraint: 'FULL',
            allowedDisciplines: ['RUN', 'STRENGTH'],
          },
          {
            startDate: day(addDays(s, 6)),
            endDate: day(addDays(s, 6)),
            trainingConstraint: 'NONE',
            allowedDisciplines: [],
          },
        ],
      }),
      {},
    ],
    [
      'injured',
      (s) => ({
        dailyTrainingStress: stress(s, 50, 5),
        activityStatus: { status: 'injured', untilDate: null },
      }),
      {},
    ],
    [
      'sick-until-wed',
      (s) => ({
        dailyTrainingStress: stress(s, 50, 5),
        activityStatus: { status: 'sick', untilDate: day(addDays(s, 2)) },
      }),
      {},
    ],
    [
      'taper-race',
      (s) => ({ dailyTrainingStress: stress(s, 80, 6) }),
      { phase: 'TAPER' as const, races: [] },
    ],
    [
      'structured-week',
      (s) => ({
        dailyTrainingStress: stress(s, 60, 5),
        declaredWeek: {
          version: 1,
          targetSessionsPerWeek: 5,
          availableWeekdays: [1, 2, 3, 5, 6],
          days: { '1': { length: 'short' }, '3': { length: 'short' }, '6': { length: 'long' } },
        },
        declaredWeekdays: [1, 2, 3, 5, 6],
        declaredSessionsPerWeek: 5,
      }),
      {},
    ],
    [
      'tired',
      (s) => ({
        dailyTrainingStress: stress(s, 70, 6),
        decision: decisionState({ overallVerdict: 'TRAIN_EASY' } as never),
        fatigueTrainingCapacity: 'LIGHT_ONLY',
      }),
      {},
    ],
  ];
  return scenarios.flatMap(([name, gate, extra]) =>
    mondays.map((start): Week => ({
      id: `fixture-${name}-${day(start)}`,
      cohort: 'fixture',
      input: {
        start,
        days: 7,
        gate: {
          ...baseContext(),
          decision: decisionState(),
          now: addDays(start, 0.25),
          ...gate(start),
        },
        targetLoad: null,
        phase: null,
        races: name === 'taper-race' ? [day(addDays(start, 6))] : [],
        history: [],
        locale: 'fr',
        ...extra,
      },
    })),
  );
}

// ── Metrics ───────────────────────────────────────────────────────────────────

type Proposal = Pick<GateProposal, 'date' | 'type' | 'intensity' | 'durationMin' | 'load'>;

const CONSTRAINT_CODES = new Set([
  'AVAILABILITY_WEEKDAY',
  'AVAILABILITY_SESSION_COUNT',
  'AVAILABILITY_HOURS',
  'AVAILABILITY_LONG_ON_SHORT_DAY',
  'AVAILABILITY_SPORT_DAY',
  'AVAILABILITY_GAP',
  'DECLARED_WINDOW_FORBIDS',
  'DECLARED_WINDOW_LIGHT',
  'ACTIVITY_STATUS_REST',
  'ACTIVITY_STATUS_LIGHT',
]);

type Scored = {
  sessions: number;
  rejected: number;
  constraintBreaks: number;
  loadGap: number;
  keysPresent: boolean;
  keysPlaced: boolean;
  adherence: number;
};

function gateOf(context: GateContext, start: Date, proposals: readonly Proposal[]): GateResult {
  return evaluatePlan(
    { ...context, planWindow: { start, days: 7 } },
    proposals.map((p) => ({
      ...p,
      sessionId: null,
      action: 'ADD' as const,
      startTime: null,
      title: null,
      rationale: null,
      strengthPrescription: null,
      endurancePrescription: null,
    })),
  );
}

function adherenceOf(history: readonly EngineHistoryEntry[], type: ActivityType): number {
  const ofType = history.filter((h) => h.type === type);
  return (ofType.filter((h) => h.completed).length + 1) / (ofType.length + 2);
}

function score(
  week: Week,
  proposals: readonly Proposal[],
  target: number,
  gate?: GateResult,
): Scored {
  const result = gate ?? gateOf(week.input.gate, week.input.start, proposals);
  const constraintBreaks = result.sessions.filter((s) =>
    s.findings.some((f) => CONSTRAINT_CODES.has(f.ruleCode)),
  ).length;
  const keys = [
    ...chooseKeySessions(proposals.map((p) => ({ ...p, intensity: p.intensity ?? null }))),
  ];
  const hardKeys = keys
    .filter((i) => PLAN_GATE_HIGH_INTENSITY.has(proposals[i].intensity ?? ''))
    .map((i) => localMidnight(proposals[i].date).getTime() / 86_400_000)
    .sort((a, b) => a - b);
  const total = proposals.reduce((sum, p) => sum + (p.load ?? 0), 0);
  return {
    sessions: proposals.length,
    rejected: result.sessions.filter((s) => s.status === 'REJECTED').length,
    constraintBreaks,
    loadGap: target > 0 ? Math.abs(total - target) / target : 0,
    keysPresent: proposals.length >= 3 ? keys.length >= 2 && keys.length <= 3 : keys.length >= 1,
    keysPlaced:
      hardKeys.every((d, i) => i === 0 || Math.round(d - hardKeys[i - 1]) >= 2) &&
      keys.every((i) => !result.sessions[i].findings.some((f) => CONSTRAINT_CODES.has(f.ruleCode))),
    adherence:
      proposals.length > 0
        ? proposals.reduce((sum, p) => sum + adherenceOf(week.input.history, p.type), 0) /
          proposals.length
        : 0,
  };
}

const percentile = (values: number[], q: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)] : 0;
};
const mean = (values: number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
const pct = (value: number) => `${(value * 100).toFixed(1)} %`;

type Side = { scored: Scored[]; latencyMs: number[]; tokens: number[]; costUsd: number[] };

function summary(side: Side) {
  const sessions = side.scored.reduce((sum, s) => sum + s.sessions, 0) || 1;
  return {
    weeks: side.scored.length,
    tokens: mean(side.tokens),
    cost: mean(side.costUsd),
    p50: percentile(side.latencyMs, 0.5),
    p95: percentile(side.latencyMs, 0.95),
    rejectRate: side.scored.reduce((sum, s) => sum + s.rejected, 0) / sessions,
    weeksWithRejection:
      side.scored.filter((s) => s.rejected > 0).length / (side.scored.length || 1),
    loadGap: mean(side.scored.map((s) => s.loadGap)),
    keysPresent: side.scored.filter((s) => s.keysPresent).length / (side.scored.length || 1),
    keysPlaced: side.scored.filter((s) => s.keysPlaced).length / (side.scored.length || 1),
    constraintsKept: 1 - side.scored.reduce((sum, s) => sum + s.constraintBreaks, 0) / sessions,
    adherence: mean(side.scored.map((s) => s.adherence)),
  };
}

// ── Run ───────────────────────────────────────────────────────────────────────

const { values: args } = parseArgs({
  options: {
    corpus: { type: 'string' },
    'before-p50': { type: 'string' },
    'before-p95': { type: 'string' },
    'before-n': { type: 'string' },
    out: { type: 'string' },
  },
});
if (!args.corpus) {
  throw new Error('--corpus <file> is required (export it with plan-corpus.sql)');
}
const corpus = JSON.parse(readFileSync(args.corpus, 'utf8')) as Corpus;
const weeks = [...realWeeks(corpus), ...fixtureWeeks()];

const model: Side = { scored: [], latencyMs: [], tokens: [], costUsd: [] };
const engineByCohort = new Map<string, Side>();
const engineOnRuns: Side = { scored: [], latencyMs: [], tokens: [], costUsd: [] };
const failures: string[] = [];

for (const week of weeks) {
  const began = performance.now();
  const built = buildWeek(week.input);
  const proposals: Proposal[] = built.sessions.map((s) => ({
    date: day(addDays(week.input.start, s.dayOffset)),
    type: s.type,
    intensity: s.intensity,
    durationMin: s.durationMin,
    load: s.load,
  }));
  // The engine's own gate pass is part of its cost; the bench's re-check below is not.
  const elapsed = performance.now() - began;
  const gate = evaluatePlan(
    { ...week.input.gate, planWindow: { start: week.input.start, days: 7 } },
    built.sessions.map((s) => ({
      sessionId: null,
      action: 'ADD' as const,
      date: day(addDays(week.input.start, s.dayOffset)),
      startTime: null,
      type: s.type,
      intensity: s.intensity,
      durationMin: s.durationMin,
      load: s.load,
      title: s.title,
      rationale: s.rationale,
      strengthPrescription: s.strengthPrescription ?? null,
      endurancePrescription: s.endurancePrescription ?? null,
    })),
  );
  const scored = score(week, proposals, built.targetLoad, gate);
  if (process.env.BENCH_DEBUG) {
    const codes = gate.sessions
      .flatMap((g) => g.findings.map((f) => f.ruleCode))
      .filter((c) => CONSTRAINT_CODES.has(c));
    console.error(
      week.id,
      `target=${built.targetLoad}`,
      `total=${proposals.reduce((a, p) => a + (p.load ?? 0), 0)}`,
      proposals
        .map((p) => `${p.date.slice(5)}:${p.type[0]}${p.intensity?.[0]}${p.durationMin}/${p.load}`)
        .join(' '),
      codes.join(','),
      scored.keysPlaced ? '' : 'KEYS-MISPLACED',
    );
  }
  if (scored.rejected > 0) {
    failures.push(`${week.id}: ${scored.rejected} rejected`);
  }
  const side = engineByCohort.get(week.cohort) ?? {
    scored: [],
    latencyMs: [],
    tokens: [],
    costUsd: [],
  };
  for (const target of week.cohort === 'run' ? [side, engineOnRuns] : [side]) {
    target.scored.push(scored);
    target.latencyMs.push(elapsed);
    target.tokens.push(0);
    target.costUsd.push(0);
  }
  engineByCohort.set(week.cohort, side);

  if (week.recorded) {
    const recorded: Proposal[] = week.recorded.s.map(
      ([date, type, intensity, durationMin, load]) => ({
        date,
        type,
        intensity,
        durationMin,
        load,
      }),
    );
    model.scored.push(score(week, recorded, built.targetLoad));
    if (week.recorded.u) {
      const [input, output, cache, modelId] = week.recorded.u;
      model.tokens.push((input ?? 0) + (output ?? 0));
      model.costUsd.push(
        aiCostUsd({
          model: modelId,
          feature: 'coach',
          inputTokens: input ?? 0,
          outputTokens: output ?? 0,
          cacheReadTokens: cache ?? 0,
        }),
      );
    }
  }
}

const recordedRejects =
  corpus.runs.flatMap((r) => r.s).filter(([, , , , , status]) => status === 'REJECTED').length /
  corpus.runs.flatMap((r) => r.s).length;
const before = summary(model);
const after = summary(engineOnRuns);
const beforeP50 = Number(args['before-p50'] ?? NaN);
const beforeP95 = Number(args['before-p95'] ?? NaN);
const ratio = (a: number, b: number) => (b === 0 ? '∞' : `×${(a / b).toFixed(0)}`);
const all = summary({
  scored: [...engineByCohort.values()].flatMap((s) => s.scored),
  latencyMs: [...engineByCohort.values()].flatMap((s) => s.latencyMs),
  tokens: [],
  costUsd: [],
});

const lines = [
  `Corpus: ${corpus.runs.length} semaines écrites par le modèle (prod), ${engineByCohort.get('history')?.scored.length ?? 0} semaines d'athlète rejouées (prod), ${engineByCohort.get('fixture')?.scored.length ?? 0} fixtures — ${weeks.length} semaines en tout.`,
  '',
  '| Critère | Avant (modèle) | Après (moteur) | Ratio |',
  '| --- | --- | --- | --- |',
  `| Tokens / semaine | ${before.tokens.toFixed(0)} | ${after.tokens.toFixed(0)} | ${ratio(before.tokens, after.tokens)} |`,
  `| Coût / semaine | ${before.cost.toFixed(4)} $ | ${after.cost.toFixed(4)} $ | ${ratio(before.cost, after.cost)} |`,
  `| Latence p50 | ${beforeP50.toFixed(0)} ms (route prod, n=${args['before-n'] ?? '?'}) | ${after.p50.toFixed(2)} ms (construction + Gate) | ${ratio(beforeP50, after.p50)} |`,
  `| Latence p95 | ${beforeP95.toFixed(0)} ms | ${after.p95.toFixed(2)} ms | ${ratio(beforeP95, after.p95)} |`,
  `| Séances rejetées par le Gate (rejouées) | ${pct(before.rejectRate)} | ${pct(after.rejectRate)} | |`,
  `| Séances rejetées par le Gate (enregistrées en prod) | ${pct(recordedRejects)} | — | |`,
  `| Semaines avec au moins un rejet | ${pct(before.weeksWithRejection)} | ${pct(after.weeksWithRejection)} | |`,
  `| Écart charge visée / générée (moyen) | ${pct(before.loadGap)} | ${pct(after.loadGap)} | |`,
  `| Semaines avec 2–3 séances clés | ${pct(before.keysPresent)} | ${pct(after.keysPresent)} | |`,
  `| Semaines aux clés bien placées | ${pct(before.keysPlaced)} | ${pct(after.keysPlaced)} | |`,
  `| Séances dans les jours, déplacements et contraintes | ${pct(before.constraintsKept)} | ${pct(after.constraintsKept)} | |`,
  `| Adhérence historique au type de séance | ${pct(before.adherence)} | ${pct(after.adherence)} | |`,
  '',
  `Moteur sur tout le corpus (${all.weeks} semaines) : rejets ${pct(all.rejectRate)}, contraintes tenues ${pct(all.constraintsKept)}, écart de charge ${pct(all.loadGap)}, clés présentes ${pct(all.keysPresent)}, bien placées ${pct(all.keysPlaced)}, p50 ${all.p50.toFixed(2)} ms, p95 ${all.p95.toFixed(2)} ms.`,
  ...[...engineByCohort].map(([cohort, side]) => {
    const s = summary(side);
    return `- ${cohort} (${s.weeks}) : rejets ${pct(s.rejectRate)}, contraintes ${pct(s.constraintsKept)}, écart ${pct(s.loadGap)}, clés ${pct(s.keysPresent)} / ${pct(s.keysPlaced)}, adhérence ${pct(s.adherence)}`;
  }),
  failures.length
    ? `\nSemaines avec un rejet côté moteur : ${failures.join(', ')}`
    : '\nAucune séance du moteur rejetée.',
];
console.log(lines.join('\n'));
if (args.out) {
  writeFileSync(
    args.out,
    JSON.stringify({ before, after, all, recordedRejects, failures }, null, 2),
  );
}
