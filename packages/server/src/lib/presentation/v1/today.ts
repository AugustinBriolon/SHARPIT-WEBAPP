import type {
  BodySignal,
  MorningChangeRow,
  SessionShapes,
  ShapeStep,
} from '@sharpit/app/lib/decision-memory/types';
import type { ActivityType } from '@prisma/client';
import { isSet } from '@sharpit/shared/value';
import { dailyTssToStrainScore } from '@sharpit/server/lib/training/load/daily-strain';
import { presentStrengthPrescription } from '@sharpit/app/lib/planned-session/strength/strength-prescription';
import type { TravelConflictView } from '@sharpit/server/lib/travel-context/travel-conflict';
import type { V1TodayConsistency } from '@sharpit/server/lib/presentation/v1/consistency';
import type { PresentationEmptyState } from '@sharpit/app/presentation/types';
import type { TodayViewModel } from '@sharpit/app/presentation/today-view-model';
import { activityTypeLabels } from '@sharpit/app/lib/format';
import { morningIntensityLabel } from '@sharpit/app/lib/morning-recalibration/sport-intensity-labels';
import type { RaceMoment } from '@sharpit/app/lib/goals/race-moment';
import type {
  V1TodayEnergyBank,
  V1TodayStress,
  V1TodayTargetBand,
} from '@sharpit/server/lib/presentation/v1/day-scores';
import type { V1DayTimelineEvent } from '@sharpit/server/lib/presentation/v1/day-timeline';

export type V1TodayPackTier = 'FULL' | 'PARTIAL' | 'LOW' | 'INSUFFICIENT';
export type { V1TodayEnergyBank, V1TodayStress, V1TodayTargetBand };
export type { V1DayTimelineEvent };

export type V1TodaySource = {
  hasContent: boolean;
  emptyState: PresentationEmptyState | null;
  hero: {
    eyebrow: string;
    headline: string;
    subline: string;
    posture: 'protect' | 'steady' | 'push' | 'uncertain';
    postureLabel?: string | null;
    focusPriority?: string | null;
    actionLine?: string | null;
    twinTrustStrip: {
      confidencePctRounded: number | null;
      limitingCauseText: string | null;
      confidenceLabel?: string | null;
      /**
       * Stable recovery frein signal code for the chip (= first of limiterSignals).
       * Null when the frein is not a recovery primary limiter.
       */
      limiterSignal?:
        | 'hrv_low'
        | 'rhr_high'
        | 'sleep_short'
        | 'sleep_poor'
        | 'subjective_low'
        | 'load_elevated'
        | null;
      limiterSignals?: Array<
        'hrv_low' | 'rhr_high' | 'sleep_short' | 'sleep_poor' | 'subjective_low' | 'load_elevated'
      >;
      /** « 2 signaux » — null below 2 freins. */
      limiterCountLabel?: string | null;
      /** Glossary labels for at most 2 frein chips. */
      limiterChipLabels?: { essential: string[]; expert: string[] } | null;
      /** « +N » when more than 2 freins. */
      limiterOverflowLabel?: string | null;
      /** Additive « Porté par » code (= first of supportSignals). */
      supportSignal?:
        | 'hrv_ok'
        | 'rhr_ok'
        | 'sleep_adequate'
        | 'sleep_quality_ok'
        | 'subjective_ok'
        | 'load_managed'
        | null;
      supportSignals?: Array<
        | 'hrv_ok'
        | 'rhr_ok'
        | 'sleep_adequate'
        | 'sleep_quality_ok'
        | 'subjective_ok'
        | 'load_managed'
      >;
      supportCountLabel?: string | null;
      /** Dual reading (ADR-023) — both variants; client picks. */
      explanation?: { essential: string; expert: string } | null;
      /** Short plain-text instruction (no Markdown/HTML) — impératif tutoyé. */
      instruction?: string | null;
      /** Stable machine verdict code. */
      stateCode?:
        | 'TRAIN_HARD'
        | 'TRAIN_SMART'
        | 'TRAIN_EASY'
        | 'RECOVER'
        | 'RACE_READY'
        | 'CAUTION'
        | 'INSUFFICIENT_DATA'
        | null;
      /** New clients hide headline so it does not repeat the tag. */
      showHeadline?: false | null;
      /** Compared to yesterday's verdict for this athlete only. */
      vsYesterday?: 'same' | 'changed' | null;
      vsYesterdayLabel?: string | null;
      /** Additive. Yesterday's verdict tag, e.g. « Hier : Prudence ». */
      vsYesterdayVerdictLabel?: string | null;
    };
    reliability?: {
      packTier: V1TodayPackTier;
      visibleGaps: readonly string[];
    } | null;
    signalPreviews: Array<{
      key: 'sleep' | 'recovery' | 'adaptation' | 'effort';
      scoreDisplay: string;
      subtitle: string | null;
    }>;
  };
  header: {
    weather: { city: string; tempC: number; condition: string } | null;
  };
  actionRow: {
    daySummaryLines: Array<{
      id: string;
      kind: 'done' | 'planned';
      primary: string;
      secondary?: string | null;
      activityType?: ActivityType;
      plannedSessionId?: string | null;
      isKey?: boolean;
      /** Why the coach wrote this session — Decision Memory rationale. */
      purpose?: string | null;
      strengthPrescription?: unknown;
      metrics?: Array<{ label: string; value: string; unit: string }> | null;
      brickLegs?: ReadonlyArray<BrickLegSource> | null;
      brickTransitionsSec?: ReadonlyArray<number | null> | null;
      complianceScore?: number | null;
    }>;
    morningRecalibration?: TodayViewModel['actionRow']['morningRecalibration'];
  };
  race?: RaceMoment | null;
};

/** A leg as the view model holds it: the planned leg, and what it was once done. */
type BrickLegSource = V1TodayBrickLeg & {
  completed?: boolean;
  activityId?: string | null;
  actual?: {
    durationSec: number | null;
    load: number | null;
    rpe: number | null;
    feeling: string | null;
  } | null;
};

/** One leg of a brick line, in the order it is done. */
export type V1TodayBrickLeg = {
  id: string;
  type: ActivityType;
  title: string;
  durationMin: number | null;
  /** Added fields — optional, so an app that does not know them still decodes the leg. */
  completed?: boolean;
  /** The activity that realized the leg, to open it. */
  activityId?: string | null;
  /** What the leg actually was, with the athlete's notes; null while only planned. */
  actual?: {
    durationSec: number | null;
    load: number | null;
    rpe: number | null;
    feeling: string | null;
  } | null;
};

export type V1TodayResponse = {
  apiVersion: 1;
  trainingDayId: string;
  empty: {
    title: string;
    message: string | null;
    code: 'NO_CONTENT';
    /** Absolute Garmin handoff URL on the canonical origin (ADR-040). */
    webURL: string;
    /** CTA label for `webURL`; null when Garmin is already connected — nothing to do. */
    actionLabel: string | null;
  } | null;
  verdict: {
    eyebrow: string;
    headline: string;
    subline: string;
    posture: 'protect' | 'steady' | 'push' | 'uncertain';
    confidencePct: number | null;
    limitingCause: string | null;
    /**
     * Additive. Frein **code** only — chip labels are localized in the app.
     * Equals `limiterSignals[0]` when present.
     */
    limiterSignal:
      | 'hrv_low'
      | 'rhr_high'
      | 'sleep_short'
      | 'sleep_poor'
      | 'subjective_low'
      | 'load_elevated'
      | null;
    /** Additive. Frein codes sorted by importance. */
    limiterSignals: Array<
      'hrv_low' | 'rhr_high' | 'sleep_short' | 'sleep_poor' | 'subjective_low' | 'load_elevated'
    >;
    /** Additive. « 2 signaux » — null below 2 freins. */
    limiterCountLabel: string | null;
    /** Additive. Glossary labels for at most 2 frein chips. */
    limiterChipLabels: { essential: string[]; expert: string[] };
    /** Additive. « +N » when more than 2 freins. */
    limiterOverflowLabel: string | null;
    /**
     * Additive. « Porté par » **code** only — equals `supportSignals[0]`.
     */
    supportSignal:
      | 'hrv_ok'
      | 'rhr_ok'
      | 'sleep_adequate'
      | 'sleep_quality_ok'
      | 'subjective_ok'
      | 'load_managed'
      | null;
    supportSignals: Array<
      'hrv_ok' | 'rhr_ok' | 'sleep_adequate' | 'sleep_quality_ok' | 'subjective_ok' | 'load_managed'
    >;
    supportCountLabel: string | null;
    /**
     * Additive. Dual reading (ADR-023) — server never picks by displayMode.
     * Never included in MORNING_VERDICT push body or logs.
     */
    explanation: { essential: string; expert: string } | null;
    /** Additive. Short plain-text instruction (impératif tutoyé, no Markdown/HTML). */
    instruction: string | null;
    /** Additive. Stable machine verdict code. */
    stateCode:
      | 'TRAIN_HARD'
      | 'TRAIN_SMART'
      | 'TRAIN_EASY'
      | 'RECOVER'
      | 'RACE_READY'
      | 'CAUTION'
      | 'INSUFFICIENT_DATA'
      | null;
    /**
     * Additive. New clients hide the headline (it used to repeat the tag).
     * `headline` stays filled for legacy builds.
     */
    showHeadline: false;
    /** Additive. Compared to yesterday's verdict for this session athlete only. */
    vsYesterday: 'same' | 'changed' | null;
    /** Legacy comparative label — keep for installed iOS. */
    vsYesterdayLabel: string | null;
    /** Additive. Yesterday's verdict tag, e.g. « Hier : Prudence ». */
    vsYesterdayVerdictLabel: string | null;
    statusLabel: string;
    actionLine: string | null;
    confidenceLabel: string | null;
    packTier: V1TodayPackTier | null;
    estimationGaps: string[];
  };
  weather: { city: string; tempC: number; condition: string } | null;
  sessions: Array<{
    id: string;
    kind: 'planned' | 'done';
    title: string;
    subtitle: string | null;
    metrics: Array<{ label: string; value: string; unit: string }>;
    sport: string | null;
    priority: boolean;
    /**
     * The prescription this line stands for, when there is one. Distinct from `id`: a
     * brick line is identified by its group, so only this addresses the session itself.
     */
    plannedSessionId: string | null;
    /** One of the week's key sessions (F2): the ones that carry the preparation. */
    isKey: boolean;
    /** Why the coach wrote this session — Decision Memory rationale; null when unknown. */
    rationale: string | null;
    /**
     * A planned strength session's exercises, as `/api/v1/planned-sessions` serves them, so the
     * app offers « Lancer la séance » as the drawer opens. Null on any other line.
     */
    strengthPrescription: unknown;
    /**
     * Set on a brick line: its legs, so a client opens the chain as one session rather
     * than its first leg alone. Null on any other line.
     */
    brickLegs: V1TodayBrickLeg[] | null;
    /**
     * Set on a brick line: the group that addresses the brick as a whole (its evaluation,
     * its analysis). `id` cannot carry it — a done brick's `id` is its first activity.
     */
    brickGroupId?: string | null;
    /** Set on a brick under way: seconds from each leg's end to the next's start (T2, …). */
    brickTransitionsSec?: Array<number | null> | null;
    /** A done session's match to its plan, 0–100; null before the analysis or off-plan. */
    complianceScore?: number | null;
  }>;
  signals: Array<{
    key: 'sleep' | 'recovery' | 'effort' | 'adaptation' | 'stress';
    score: string;
    caption: string | null;
  }>;
  /** Null when the caller could not resolve the athlete's recent activities. */
  consistency: V1TodayConsistency | null;
  /**
   * The night's proposal for today's session — eased (`DOWN`) or raised (`UP`) — while it waits
   * for the athlete's answer (`/api/v1/morning-recalibration/action`); null otherwise.
   */
  morningProposal: V1TodayMorningProposal | null;
  /** The proposal the athlete answered today; null before that. */
  morningAnswer: V1TodayMorningAnswer | null;
  /** Race day, or the race result up to three days after (`selectRaceMoment`); null otherwise. */
  race: V1TodayRace | null;
  /** Garmin daily stress 0–100 (ADR-079); absent on older clients / when unknown. */
  stress?: V1TodayStress | null;
  /** SharpIt-native Energy Bank 0–100 (ADR-079); absent when readiness is missing. */
  energyBank?: V1TodayEnergyBank | null;
  /** Today's target strain band 0–21 (ADR-079). */
  targetBand?: V1TodayTargetBand | null;
  /** Chronological day events (sleep, sessions, meals, stress, check-ins). */
  timeline?: V1DayTimelineEvent[];
};

export type V1TodayRace = RaceMoment;

export type V1TodayMorningSide = {
  intensityLabel: string | null;
  durationMin: number | null;
  description: string | null;
  /** The day's effort once this session is done, on the 0–21 scale; null without a load. */
  strain?: number | null;
};

/** One length the athlete may choose, and all that goes with it (ADR-249). */
export type V1TodayMorningLength = {
  durationMin: number;
  strain: number | null;
  summary: string;
  steps: readonly ShapeStep[];
};

export type V1TodayMorningProposal = {
  /** False until the morning check-in: the card then invites to it, to refine the proposal. */
  checkInDone: boolean;
  decisionId: string;
  sessionId: string;
  sessionType: string;
  direction: 'DOWN' | 'UP';
  changeSummary: string;
  why: string;
  /** The session before and after, figure by figure (ADR-200). */
  changes?: readonly MorningChangeRow[];
  /** What the body says, against the athlete's own range. */
  evidence?: readonly BodySignal[];
  /** An endurance session before and after, step by step. */
  shapes?: SessionShapes;
  from: V1TodayMorningSide;
  to: V1TodayMorningSide;
  /** Shortest first; empty when there is only the change advised. */
  lengths: readonly V1TodayMorningLength[];
  /** The length advised, whatever was chosen since. */
  advisedMin: number | null;
};

/** Today's proposal once answered: what was decided, still open to another answer. */
export type V1TodayMorningAnswer = V1TodayMorningProposal & { isAccepted: boolean };

const CONNECT_SOURCES_EMPTY = {
  title: 'Pas encore de données',
  message:
    'Connecte tes sources pour que ton Twin lise ton sommeil, ta récupération et tes séances.',
  actionLabel: 'Connecter une source',
} as const;

function projectEmpty(
  source: V1TodaySource,
  input: V1TodayProjectionInput,
): V1TodayResponse['empty'] {
  if (source.hasContent && source.emptyState === null) {
    return null;
  }
  return emptyPayload(source.emptyState, input);
}

function emptyPayload(
  emptyState: V1TodaySource['emptyState'],
  input: V1TodayProjectionInput,
): NonNullable<V1TodayResponse['empty']> {
  const webURL = `${input.webOrigin.replace(/\/$/, '')}/settings/integrations`;
  if (!input.garminConnected) {
    return { ...CONNECT_SOURCES_EMPTY, code: 'NO_CONTENT', webURL };
  }
  return {
    title: emptyState?.title ?? 'Pas encore de données',
    message: emptyState?.description ?? null,
    code: 'NO_CONTENT',
    webURL,
    actionLabel: null,
  };
}

function sportLabel(activityType: ActivityType | undefined): string | null {
  if (!activityType) {
    return null;
  }
  return activityTypeLabels[activityType] ?? null;
}

/** Always a string (old clients decode non-null). Prefer posture tag, else eyebrow. */
function resolveStatusLabel(hero: V1TodaySource['hero']): string {
  const fromPosture = hero.postureLabel?.trim();
  if (fromPosture) {
    return fromPosture;
  }
  return hero.eyebrow;
}

function resolveActionLine(hero: V1TodaySource['hero']): string | null {
  const fromFocus = hero.focusPriority?.trim();
  if (fromFocus) {
    return fromFocus;
  }
  const fromAction = hero.actionLine?.trim();
  if (fromAction) {
    return fromAction;
  }
  return hero.subline || null;
}

function projectVerdictAdditive(strip: V1TodaySource['hero']['twinTrustStrip']) {
  const limiterSignals = [...(strip.limiterSignals ?? [])];
  if (limiterSignals.length === 0 && strip.limiterSignal) {
    limiterSignals.push(strip.limiterSignal);
  }
  const supportSignals = [...(strip.supportSignals ?? [])];
  if (supportSignals.length === 0 && strip.supportSignal) {
    supportSignals.push(strip.supportSignal);
  }
  const limiterCountLabel =
    strip.limiterCountLabel ??
    (limiterSignals.length >= 2 ? `${limiterSignals.length} signaux` : null);
  const supportCountLabel =
    strip.supportCountLabel ??
    (supportSignals.length >= 2 ? `${supportSignals.length} signaux` : null);
  const limiterOverflowLabel =
    strip.limiterOverflowLabel ??
    (limiterSignals.length > 2 ? `+${limiterSignals.length - 2}` : null);
  return {
    limiterSignal: limiterSignals[0] ?? strip.limiterSignal ?? null,
    limiterSignals,
    limiterCountLabel,
    limiterChipLabels: strip.limiterChipLabels ?? { essential: [], expert: [] },
    limiterOverflowLabel,
    supportSignal: supportSignals[0] ?? strip.supportSignal ?? null,
    supportSignals,
    supportCountLabel,
    explanation: strip.explanation ?? null,
    instruction: strip.instruction?.trim() || null,
    stateCode: strip.stateCode ?? null,
    showHeadline: false as const,
    vsYesterday: strip.vsYesterday ?? null,
    vsYesterdayLabel: strip.vsYesterdayLabel ?? null,
    vsYesterdayVerdictLabel: strip.vsYesterdayVerdictLabel ?? null,
  };
}

function projectVerdict(
  hero: V1TodaySource['hero'],
  empty: V1TodayResponse['empty'],
): V1TodayResponse['verdict'] {
  const strip = hero.twinTrustStrip;
  const additive = projectVerdictAdditive(strip);
  // actionLine stays filled for TestFlight — prefer instruction, else legacy focus path.
  const actionLine = additive.instruction ?? resolveActionLine(hero);
  return {
    eyebrow: hero.eyebrow,
    headline: empty ? empty.title : hero.headline,
    subline: hero.subline,
    posture: hero.posture,
    confidencePct: strip.confidencePctRounded,
    limitingCause: strip.limitingCauseText,
    ...additive,
    statusLabel: resolveStatusLabel(hero),
    actionLine,
    confidenceLabel: strip.confidenceLabel ?? null,
    packTier: hero.reliability?.packTier ?? null,
    estimationGaps: [...(hero.reliability?.visibleGaps ?? [])],
  };
}

function projectSessions(
  lines: V1TodaySource['actionRow']['daySummaryLines'],
): V1TodayResponse['sessions'] {
  return lines.map((line, index) => ({
    id: v1SessionId(line),
    kind: line.kind,
    title: line.primary,
    subtitle: line.secondary ?? null,
    metrics: line.metrics ?? [],
    sport: sportLabel(line.activityType),
    priority: index === 0,
    plannedSessionId: line.plannedSessionId ?? null,
    isKey: line.isKey ?? false,
    rationale: line.purpose ?? null,
    strengthPrescription:
      line.kind === 'planned' ? presentStrengthPrescription(line.strengthPrescription) : null,
    brickLegs:
      line.brickLegs?.map(({ id, type, title, durationMin, completed, activityId, actual }) => ({
        id,
        type,
        title,
        durationMin,
        completed: completed ?? false,
        activityId: activityId ?? null,
        actual: actual ?? null,
      })) ?? null,
    brickTransitionsSec: line.brickTransitionsSec ? [...line.brickTransitionsSec] : null,
    brickGroupId: line.brickLegs?.length ? line.id : null,
    complianceScore: line.kind === 'done' ? (line.complianceScore ?? null) : null,
  }));
}

/**
 * A done brick line's id is its group, yet app versions before brick legs open a done line as the
 * activity it names: they get the first done leg's activity, a real one. Clients that know
 * `brickLegs` open the whole brick and do not read this id.
 */
function v1SessionId(line: V1TodaySource['actionRow']['daySummaryLines'][number]): string {
  if (line.kind !== 'done' || !line.brickLegs?.length) {
    return line.id;
  }
  return line.brickLegs.find((leg) => leg.completed && leg.activityId)?.activityId ?? line.id;
}

function projectOvernightSignals(
  previews: V1TodaySource['hero']['signalPreviews'],
): V1TodayResponse['signals'] {
  return previews
    .filter((signal) => signal.key === 'sleep' || signal.key === 'recovery')
    .map((signal) => ({
      key: signal.key,
      score: signal.scoreDisplay,
      caption: signal.subtitle,
    }));
}

export type V1TodayProjectionInput = {
  trainingDayId: string;
  webOrigin: string;
  /**
   * Regularity is not part of the Today view model — the web computes it client-side
   * from a separate activity fetch — so the caller resolves it and passes it in.
   */
  consistency?: V1TodayConsistency | null;
  /** Decides the empty state's copy and action; unknown reads as not connected. */
  garminConnected?: boolean;
  /** Whether the morning check-in is done; unknown reads as done (no invitation). */
  morningCheckInDone?: boolean;
  /** The proposal as decided or waiting: the Today view model only keeps part of it. */
  recalibration?: V1TodaySource['actionRow']['morningRecalibration'] | null;
  /** The day's load so far, which the session of the proposal adds to. */
  loadSoFar?: number | null;
  /** ADR-079 day scores — computed outside the Today view model. */
  stress?: V1TodayStress | null;
  energyBank?: V1TodayEnergyBank | null;
  targetBand?: V1TodayTargetBand | null;
  /** Day timeline — computed outside the Today view model. */
  timeline?: V1DayTimelineEvent[];
  /**
   * The plan horizon (ADR-095): a week SharpIt wrote because the plan was running out, waiting
   * for the athlete to look at it. Today only; null otherwise.
   */
  planHorizon?: { startDate: string; sessionCount: number } | null;
  /**
   * The first trip or constraint over the next two weeks with sessions to do that do not fit
   * it (`readTravelConflictView`): Résumé offers to adjust the plan. Today only; null otherwise.
   */
  travelConflict?: TravelConflictView;
};

function stressCaption(value: number): string {
  if (value >= 75) {
    return 'Élevé';
  }
  if (value >= 50) {
    return 'Modéré';
  }
  return 'Calme';
}

function projectSignals(
  previews: V1TodaySource['hero']['signalPreviews'],
  stress: V1TodayStress | null | undefined,
): V1TodayResponse['signals'] {
  const overnight = projectOvernightSignals(previews);
  if (!stress) {
    return overnight;
  }
  return [
    ...overnight,
    {
      key: 'stress',
      score: String(Math.round(stress.value)),
      caption: stressCaption(stress.value),
    },
  ];
}

export function projectV1Today(
  source: V1TodaySource,
  input: V1TodayProjectionInput,
): V1TodayResponse {
  const empty = projectEmpty(source, input);
  return {
    apiVersion: 1,
    trainingDayId: input.trainingDayId,
    empty,
    verdict: projectVerdict(source.hero, empty),
    weather: source.header.weather,
    sessions: projectSessions(source.actionRow.daySummaryLines),
    signals: projectSignals(source.hero.signalPreviews, input.stress),
    consistency: input.consistency ?? null,
    ...projectMorning(source, input),
    race: source.race ?? null,
    stress: input.stress ?? null,
    energyBank: input.energyBank ?? null,
    targetBand: input.targetBand ?? null,
    timeline: input.timeline ?? [],
  };
}

function projectMorning(
  source: V1TodaySource,
  input: V1TodayProjectionInput,
): Pick<V1TodayResponse, 'morningProposal' | 'morningAnswer'> {
  const recalibration = input.recalibration ?? source.actionRow.morningRecalibration;
  const proposal = recalibration ? projectMorningProposal(recalibration, input) : null;
  const isAccepted = recalibration?.status === 'ACCEPTED';
  const isAnswered = isAccepted || recalibration?.status === 'REJECTED';
  return {
    morningProposal: recalibration?.status === 'PRESENTED' ? proposal : null,
    morningAnswer: proposal && isAnswered ? { ...proposal, isAccepted } : null,
  };
}

function projectMorningProposal(
  recalibration: NonNullable<V1TodaySource['actionRow']['morningRecalibration']>,
  input: V1TodayProjectionInput,
): V1TodayMorningProposal {
  const checkInDone = input.morningCheckInDone ?? true;
  // shortcut: this session alone; another one still to do today is not added, once two a day are common.
  const strain = (load: number | null) =>
    isSet(load) ? dailyTssToStrainScore((input.loadSoFar ?? 0) + load) : null;
  const label = (intensity: string | null) =>
    morningIntensityLabel(recalibration.sessionType, intensity);
  return {
    checkInDone,
    decisionId: recalibration.decisionId,
    sessionId: recalibration.sessionId,
    sessionType: recalibration.sessionType,
    direction: recalibration.direction,
    changeSummary: recalibration.changeSummary,
    why: recalibration.why,
    changes: recalibration.changes ?? [],
    evidence: recalibration.evidence ?? [],
    shapes: recalibration.shapes,
    from: {
      intensityLabel: label(recalibration.fromIntensity),
      durationMin: recalibration.fromDurationMin,
      description: recalibration.fromDescription,
      strain: strain(recalibration.fromLoad),
    },
    to: {
      intensityLabel: label(recalibration.toIntensity),
      durationMin: recalibration.toDurationMin,
      description: recalibration.toDescription,
      strain: strain(recalibration.toLoad),
    },
    lengths: (recalibration.lengths ?? []).map(({ load, ...length }) => ({
      ...length,
      strain: strain(load),
    })),
    advisedMin: recalibration.advisedMin ?? recalibration.toDurationMin,
  };
}

function sourceFromViewModel(vm: TodayViewModel): V1TodaySource {
  return {
    hasContent: vm.hasContent,
    emptyState: vm.emptyState,
    hero: {
      eyebrow: vm.hero.eyebrow,
      headline: vm.hero.headline,
      subline: vm.hero.subline,
      posture: vm.hero.posture,
      postureLabel: vm.hero.postureLabel,
      focusPriority: vm.hero.focusPriority,
      actionLine: vm.hero.actionLine,
      twinTrustStrip: {
        confidencePctRounded: vm.hero.twinTrustStrip.confidencePctRounded,
        limitingCauseText: vm.hero.twinTrustStrip.limitingCauseText,
        confidenceLabel: vm.hero.twinTrustStrip.confidenceLabel,
        limiterSignal: vm.hero.twinTrustStrip.limiterSignal,
        limiterSignals: vm.hero.twinTrustStrip.limiterSignals,
        limiterCountLabel: vm.hero.twinTrustStrip.limiterCountLabel,
        limiterChipLabels: vm.hero.twinTrustStrip.limiterChipLabels,
        limiterOverflowLabel: vm.hero.twinTrustStrip.limiterOverflowLabel,
        supportSignal: vm.hero.twinTrustStrip.supportSignal,
        supportSignals: vm.hero.twinTrustStrip.supportSignals,
        supportCountLabel: vm.hero.twinTrustStrip.supportCountLabel,
        explanation: vm.hero.twinTrustStrip.explanation,
        instruction: vm.hero.twinTrustStrip.instruction,
        stateCode: vm.hero.twinTrustStrip.stateCode,
        showHeadline: vm.hero.twinTrustStrip.showHeadline,
        vsYesterday: vm.hero.twinTrustStrip.vsYesterday,
        vsYesterdayLabel: vm.hero.twinTrustStrip.vsYesterdayLabel,
        vsYesterdayVerdictLabel: vm.hero.twinTrustStrip.vsYesterdayVerdictLabel,
      },
      reliability: vm.hero.reliability
        ? {
            packTier: vm.hero.reliability.packTier,
            visibleGaps: vm.hero.reliability.visibleGaps,
          }
        : null,
      signalPreviews: vm.hero.signalPreviews.map((signal) => ({
        key: signal.key,
        scoreDisplay: signal.scoreDisplay,
        subtitle: signal.subtitle,
      })),
    },
    header: {
      weather: vm.header.weather
        ? {
            city: vm.header.weather.city,
            tempC: vm.header.weather.tempC,
            condition: vm.header.weather.condition,
          }
        : null,
    },
    actionRow: {
      daySummaryLines: vm.actionRow.daySummaryLines.map((line) => ({
        id: line.id,
        kind: line.kind,
        primary: line.primary,
        secondary: line.secondary,
        activityType: line.activityType,
        plannedSessionId: line.plannedSessionId,
        isKey: line.isKey,
        purpose: line.purpose,
        metrics: line.metrics,
        brickLegs: line.brickLegs,
        brickTransitionsSec: line.brickTransitionsSec,
        complianceScore: line.complianceScore,
      })),
      morningRecalibration: vm.actionRow.morningRecalibration,
    },
    race: vm.race ?? null,
  };
}

export function projectV1TodayFromViewModel(
  vm: TodayViewModel,
  input: V1TodayProjectionInput,
): V1TodayResponse {
  return projectV1Today(sourceFromViewModel(vm), input);
}
