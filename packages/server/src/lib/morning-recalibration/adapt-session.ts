import type { ActivityType, SessionIntensity } from '@prisma/client';
import { isSet } from '@sharpit/shared/value';
import {
  isEnduranceMorningSport,
  morningIntensityLabel,
} from '@sharpit/app/lib/morning-recalibration/sport-intensity-labels';
import { formatEndurancePrescriptionSummary } from '@sharpit/app/lib/planned-session/endurance/coach-endurance-prescription';
import {
  enduranceSportFromActivityType,
  parseEndurancePrescription,
  type EndurancePrescription,
  type EnduranceStep,
} from '@sharpit/app/lib/planned-session/endurance/endurance-prescription';
import {
  formatDurationLabel,
  formatTargetLabel,
} from '@sharpit/app/lib/planned-session/endurance/endurance-preview';
import {
  intensityFromTarget,
  resolveEnduranceTarget,
  type AthleteThresholds,
} from '@sharpit/app/lib/planned-session/endurance/endurance-targets';
import { coherentTitle } from '@sharpit/app/lib/planned-session/endurance/session-coherence';
import {
  enduranceDose,
  isHardIntensity,
  isWorkStep,
  sessionShape,
  type EnduranceDose,
} from '@sharpit/app/lib/planned-session/endurance/session-dose';
import {
  addWorkBlocks,
  impliedPrescription,
  rewriteEndurance,
  trimWork,
} from '@sharpit/app/lib/planned-session/endurance/session-rewrite';
import {
  addStrengthSets,
  INTENSITY_SHORT,
  renameIntensityInText,
  easeStrengthSets,
  strengthVolume,
} from '@sharpit/app/lib/planned-session/intensity-retarget';
import {
  formatStrengthPrescriptionSummary,
  parseStrengthPrescription,
  type StrengthPrescription,
} from '@sharpit/app/lib/planned-session/strength/strength-prescription';
import type {
  MorningChangeRow,
  MorningLever,
  SessionShapes,
} from '@sharpit/app/lib/decision-memory/types';
import { adaptMorningSessionDescription } from '@sharpit/server/lib/morning-recalibration/adapt-session-description';

/**
 * What each lever does to a session, whatever its sport (ADR-200). The same function writes the
 * proposal and the accepted session, so what the athlete reads is what they get.
 *
 * - ADD_WORK: an easy session gains blocks of tempo, or a set on its main exercises; same length.
 * - RAISE: a recovery outing is done in endurance.
 * - TRIM_WORK: a hard session keeps its intensity and loses 40 % of its work.
 * - EASE: the work goes and the session is a quarter shorter.
 * - REST: half an hour of recovery at most.
 */

export type SessionToAdapt = {
  type: ActivityType;
  intensity: SessionIntensity | null;
  durationMin: number | null;
  load: number | null;
  title: string | null;
  description: string | null;
  endurancePrescription?: unknown;
  strengthPrescription?: unknown;
};

export type AdaptedSession = {
  intensity: SessionIntensity;
  durationMin: number | null;
  load: number | null;
  title: string | null;
  fromDescription: string | null;
  description: string | null;
  /** Undefined: leave the steps as they are. */
  endurancePrescription?: EndurancePrescription;
  /** Undefined: leave the sets as they are. */
  strengthPrescription?: StrengthPrescription;
  /** Before and after, figure by figure; only what moves. */
  changes: MorningChangeRow[];
  /** Undefined for strength, which has no steps in time. */
  shapes?: SessionShapes;
  summary: string;
};

/** Bosquet 2007: volume comes down by 41 to 60 % with the intensity kept. */
const TRIM_KEEP = 0.6;
/** Nuuttila 2022: a quarter less volume and no hard work on a step down. */
const EASE_DURATION = 0.75;
const EASE_MIN_MINUTES = 20;
const REST_MAX_MINUTES = 30;
/** Under this much stress either way, the athlete would not feel the difference: no change. */
const TANGIBLE_STRESS = 0.1;
/** Work added to an easy session, in seconds, for it to be worth saying. */
const TANGIBLE_WORK_SEC = 6 * 60;
const MINUTES_PER_SET = 2;
/** What is kept of a strength session's sets and loads. */
const STRENGTH_KEEP = {
  EASE: { sets: 2 / 3, load: 0.9 },
  REST: { sets: 0.5, load: 0.6 },
};

/** The shortest outing offered, and by how much the athlete's own choice moves. */
const SHORTEST_CHOICE_MINUTES = 15;
const CHOICE_STEP_MINUTES = 5;
/** Shares of the work kept, tried one by one: repeats only come off whole. */
const TRIM_CHOICES = Array.from({ length: 17 }, (_, index) => (18 - index) * 0.05);

const toFive = (minutes: number): number => Math.round(minutes / 5) * 5;
const text = (value: string | null | undefined): string | null => value?.trim() || null;

function easedMinutes(durationMin: number): number {
  return Math.min(durationMin, Math.max(EASE_MIN_MINUTES, toFive(durationMin * EASE_DURATION)));
}

const row = (label: string, from: string | null, to: string | null): MorningChangeRow[] =>
  from !== to && (from || to) ? [{ label, from: from ?? '—', to: to ?? '—' }] : [];

/** A figure that moves, with by how much: « 45 », « 53 », « +18 % ». */
function figureRow(
  label: string,
  from: number | null,
  to: number | null,
  unit = '',
): MorningChangeRow[] {
  const worded = (value: number | null) => (isSet(value) ? `${Math.round(value)}${unit}` : null);
  const share = from && isSet(to) ? Math.round((to / from - 1) * 100) : 0;
  const delta = share === 0 ? {} : { delta: `${share > 0 ? '+' : '−'}${Math.abs(share)} %` };
  return row(label, worded(from), worded(to)).map((moved) => ({ ...moved, ...delta }));
}

function summaryOf(parts: Array<string | null>): string {
  return parts.filter(Boolean).join(' · ');
}

const loadMove = (from: number | null, to: number | null): string | null =>
  isSet(from) && isSet(to) && Math.round(from) !== Math.round(to)
    ? `charge ${Math.round(from)} → ${Math.round(to)}`
    : null;
const durationMove = (from: number | null, to: number | null): string | null =>
  isSet(from) && isSet(to) && from !== to ? `${from} → ${to} min` : null;

// ─── Endurance ──────────────────────────────────────────────────────────────

type Guided = { step: EnduranceStep; times: number };

/** The steps that make the session: its work when it has some, else its longest easy part. */
function mainSteps(
  prescription: EndurancePrescription,
  intensity: SessionIntensity | null,
): Guided[] {
  const all = prescription.blocks.flatMap((block): Guided[] =>
    block.kind === 'step'
      ? [{ step: block.step, times: 1 }]
      : block.steps.map((step) => ({ step, times: block.iterations })),
  );
  const work = all.filter(({ step }) => isWorkStep(step, prescription.sport, intensity));
  return work.length > 0 ? work : all.filter(({ step }) => step.kind === 'interval').slice(0, 1);
}

/** « 3 × 8 min tempo », or null for a session without work. */
function workLabel(
  prescription: EndurancePrescription,
  intensity: SessionIntensity | null,
): string | null {
  const labels = mainSteps(prescription, intensity)
    .filter(({ step }) => isWorkStep(step, prescription.sport, intensity))
    .map(({ step, times }) => {
      const held = intensityFromTarget(prescription.sport, step.target) ?? intensity;
      const length = `${times > 1 ? `${times} × ` : ''}${formatDurationLabel(step.duration)}`;
      return held ? `${length} ${INTENSITY_SHORT[held]}` : length;
    });
  return labels.length > 0 ? labels.join(' + ') : null;
}

function targetLabel(
  prescription: EndurancePrescription,
  intensity: SessionIntensity | null,
  thresholds: AthleteThresholds,
): string | null {
  const [main] = mainSteps(prescription, intensity);
  return main
    ? formatTargetLabel(
        resolveEnduranceTarget(main.step.target, thresholds, prescription.sport).resolved,
      )
    : null;
}

/** What the athlete asked for in place of the lever's own measure: its length, or its share of work. */
type Choice = { minutes?: number; keep?: number };

type EnduranceMove = { prescription: EndurancePrescription; intensity: SessionIntensity };

type Outing = {
  before: EndurancePrescription;
  intensity: SessionIntensity;
  durationMin: number;
  thresholds: AthleteThresholds;
};

function moveEndurance(
  lever: MorningLever,
  { before, intensity, durationMin, thresholds }: Outing,
  chosen?: Choice,
): EnduranceMove | null {
  const at = (to: SessionIntensity, minutes: number): EnduranceMove | null => {
    const prescription = rewriteEndurance({
      prescription: before,
      durationMin: minutes,
      from: intensity,
      to,
      thresholds,
    });
    return prescription ? { prescription, intensity: to } : null;
  };
  switch (lever) {
    case 'ADD_WORK': {
      const prescription = addWorkBlocks(before, 'TEMPO');
      return prescription && { prescription, intensity: 'TEMPO' };
    }
    case 'RAISE':
      return at('ENDURANCE', durationMin);
    case 'TRIM_WORK': {
      const prescription = trimWork(before, intensity, chosen?.keep ?? TRIM_KEEP);
      return prescription && { prescription, intensity };
    }
    case 'EASE':
      return at(
        isHardIntensity(intensity) ? 'ENDURANCE' : 'RECOVERY',
        chosen?.minutes ?? easedMinutes(durationMin),
      );
    case 'REST':
      return at('RECOVERY', chosen?.minutes ?? Math.min(durationMin, REST_MAX_MINUTES));
  }
}

function isTangible(lever: MorningLever, before: EnduranceDose, after: EnduranceDose): boolean {
  const share = after.stress / before.stress - 1;
  switch (lever) {
    case 'ADD_WORK':
      return after.workSec - before.workSec >= TANGIBLE_WORK_SEC && share > 0;
    case 'RAISE':
      return share >= TANGIBLE_STRESS;
    default:
      return share <= -TANGIBLE_STRESS;
  }
}

function adaptEndurance(
  session: SessionToAdapt & { intensity: SessionIntensity },
  lever: MorningLever,
  thresholds: AthleteThresholds,
  chosen?: Choice,
): AdaptedSession | null {
  const sport = enduranceSportFromActivityType(session.type);
  const stored = parseEndurancePrescription(session.endurancePrescription);
  const { intensity } = session;
  const durationMin =
    session.durationMin ??
    (stored &&
      Math.round(enduranceDose({ prescription: stored, intensity, thresholds }).totalSec / 60));
  if (!sport || !durationMin || (lever === 'EASE' && intensity === 'RECOVERY')) {
    return null;
  }
  const before = stored ? { ...stored, sport } : impliedPrescription(sport, durationMin, intensity);
  const moved = moveEndurance(lever, { before, intensity, durationMin, thresholds }, chosen);
  if (!moved) {
    return null;
  }
  const doseBefore = enduranceDose({ prescription: before, intensity, thresholds });
  const doseAfter = enduranceDose({
    prescription: moved.prescription,
    intensity: moved.intensity,
    thresholds,
  });
  // Sprints given up for an easy run weigh the same on paper, and spare the muscles (ADR-234).
  const sparesSprints = before.focus === 'SPRINT' && moved.prescription.focus !== 'SPRINT';
  // A length the athlete chose only has to ask less than the plan, by however little.
  const isWorthIt = chosen
    ? doseAfter.stress < doseBefore.stress
    : isTangible(lever, doseBefore, doseAfter);
  if (doseBefore.stress <= 0 || (!sparesSprints && !isWorthIt)) {
    return null;
  }
  const removedMin = (doseBefore.totalSec - doseAfter.totalSec) / 60;
  const toDuration = {
    ADD_WORK: durationMin,
    RAISE: durationMin,
    TRIM_WORK: Math.max(1, Math.round(durationMin - removedMin)),
    EASE: chosen?.minutes ?? easedMinutes(durationMin),
    REST: chosen?.minutes ?? Math.min(durationMin, REST_MAX_MINUTES),
  }[lever];
  const load = isSet(session.load)
    ? Math.round(session.load * (doseAfter.stress / doseBefore.stress))
    : null;
  const workBefore = workLabel(before, intensity);
  const workAfter = workLabel(moved.prescription, moved.intensity);
  const label = (value: SessionIntensity) => morningIntensityLabel(session.type, value);
  const title = renameIntensityInText(session.title, intensity, moved.intensity);
  return {
    intensity: moved.intensity,
    durationMin: toDuration,
    load,
    title: title && coherentTitle(title, session.type, moved.intensity),
    fromDescription: formatEndurancePrescriptionSummary(before),
    description: formatEndurancePrescriptionSummary(moved.prescription),
    endurancePrescription: moved.prescription,
    changes: [
      ...(workBefore || workAfter
        ? row('Blocs', workBefore ?? 'Aucun', workAfter ?? 'Aucun')
        : row('Intensité', label(intensity), label(moved.intensity))),
      ...row(
        'Cible',
        targetLabel(before, intensity, thresholds),
        targetLabel(moved.prescription, moved.intensity, thresholds),
      ),
      ...figureRow('Durée', durationMin, toDuration, ' min'),
      ...figureRow('Charge', session.load, load),
    ],
    shapes: {
      from: sessionShape({ prescription: before, intensity, thresholds }),
      to: sessionShape({
        prescription: moved.prescription,
        intensity: moved.intensity,
        thresholds,
      }),
    },
    summary: summaryOf([
      workAfter
        ? workBefore
          ? `${workBefore} → ${workAfter}`
          : workAfter
        : `${label(intensity)} → ${label(moved.intensity)}`,
      durationMove(durationMin, toDuration),
      loadMove(session.load, load),
    ]),
  };
}

// ─── Strength ───────────────────────────────────────────────────────────────

function easedIntensity(lever: MorningLever, intensity: SessionIntensity): SessionIntensity {
  return lever === 'REST' || !isHardIntensity(intensity) ? 'RECOVERY' : 'ENDURANCE';
}

function raiseStrength(
  session: SessionToAdapt & { intensity: SessionIntensity },
  stored: StrengthPrescription,
): AdaptedSession | null {
  const raised = addStrengthSets(stored);
  if (!raised) {
    return null;
  }
  const before = strengthVolume(stored);
  const after = strengthVolume(raised.prescription);
  const added = after.sets - before.sets;
  const durationMin = isSet(session.durationMin)
    ? toFive(session.durationMin + added * MINUTES_PER_SET)
    : null;
  const load = isSet(session.load) ? Math.round(session.load * (after.sets / before.sets)) : null;
  return {
    intensity: session.intensity,
    durationMin,
    load,
    title: session.title,
    fromDescription: formatStrengthPrescriptionSummary(stored),
    description: formatStrengthPrescriptionSummary(raised.prescription),
    strengthPrescription: raised.prescription,
    changes: strengthRows(session, stored, raised.prescription, durationMin, load),
    summary: summaryOf([`+1 série : ${raised.exercises.join(', ')}`, loadMove(session.load, load)]),
  };
}

function strengthRows(
  session: SessionToAdapt,
  before: StrengthPrescription,
  after: StrengthPrescription,
  durationMin: number | null,
  load: number | null,
): MorningChangeRow[] {
  const from = strengthVolume(before);
  const to = strengthVolume(after);
  const kilos = (value: number) => (value > 0 ? value : null);
  return [
    ...figureRow('Séries', from.sets, to.sets),
    ...figureRow('Volume', kilos(from.tonnageKg), kilos(to.tonnageKg), ' kg'),
    ...figureRow('Durée', session.durationMin, durationMin, ' min'),
    ...figureRow('Charge', session.load, load),
  ];
}

function easeStrength(
  session: SessionToAdapt & { intensity: SessionIntensity },
  lever: MorningLever,
  stored: StrengthPrescription | null,
): AdaptedSession | null {
  const intensity = easedIntensity(lever, session.intensity);
  if (intensity === session.intensity) {
    return null;
  }
  const eased =
    stored && easeStrengthSets(stored, STRENGTH_KEEP[lever === 'REST' ? 'REST' : 'EASE']);
  const before = stored ? strengthVolume(stored) : null;
  const after = eased ? strengthVolume(eased) : null;
  if (before && after && after.sets >= before.sets && after.tonnageKg >= before.tonnageKg) {
    return null;
  }
  const ratio = before && after && before.sets > 0 ? after.sets / before.sets : 0.7;
  const durationMin = !isSet(session.durationMin)
    ? null
    : lever === 'REST'
      ? Math.min(session.durationMin, REST_MAX_MINUTES)
      : easedMinutes(session.durationMin);
  const load = isSet(session.load) ? Math.round(session.load * ratio) : null;
  const label = (value: SessionIntensity) => morningIntensityLabel(session.type, value);
  return {
    intensity,
    durationMin,
    load,
    title: session.title,
    fromDescription: stored ? formatStrengthPrescriptionSummary(stored) : text(session.description),
    description: eased
      ? formatStrengthPrescriptionSummary(eased)
      : adaptMorningSessionDescription({
          type: session.type,
          description: session.description,
          direction: 'DOWN',
        }),
    ...(eased ? { strengthPrescription: eased } : {}),
    changes: [
      ...row('Intensité', label(session.intensity), label(intensity)),
      ...(stored && eased
        ? strengthRows(session, stored, eased, durationMin, load)
        : [
            ...figureRow('Durée', session.durationMin, durationMin, ' min'),
            ...figureRow('Charge', session.load, load),
          ]),
    ],
    summary: summaryOf([
      `${label(session.intensity)} → ${label(intensity)}`,
      durationMove(session.durationMin, durationMin),
      loadMove(session.load, load),
    ]),
  };
}

/**
 * The session with a lever applied, or null when the lever has nothing real to move: no work to
 * trim, no room for blocks, mobility only, or a difference too small to feel.
 */
export function adaptSession(
  session: SessionToAdapt,
  lever: MorningLever,
  thresholds: AthleteThresholds,
  chosen?: Choice,
): AdaptedSession | null {
  const { intensity } = session;
  if (!intensity) {
    return null;
  }
  const rated = { ...session, intensity };
  if (isEnduranceMorningSport(session.type)) {
    return adaptEndurance(rated, lever, thresholds, chosen);
  }
  const stored = parseStrengthPrescription(session.strengthPrescription);
  if (lever === 'ADD_WORK' || lever === 'RAISE') {
    return stored ? raiseStrength(rated, stored) : null;
  }
  return easeStrength(rated, lever, stored);
}

/**
 * Every length the athlete may choose in place of the one advised, shortest first, each a whole
 * session of its own. Only an outing made shorter has them: sets are not minutes, and work added
 * to an easy outing leaves its length alone. Empty when there is no choice to make.
 */
export function lengthChoices(
  session: SessionToAdapt,
  lever: MorningLever,
  thresholds: AthleteThresholds,
): AdaptedSession[] {
  const advised = isEnduranceMorningSport(session.type)
    ? adaptSession(session, lever, thresholds)
    : null;
  const planned = session.durationMin;
  if (!advised?.durationMin || !planned || advised.durationMin >= planned) {
    return [];
  }
  const tries: Choice[] =
    lever === 'TRIM_WORK'
      ? TRIM_CHOICES.map((keep) => ({ keep }))
      : Array.from({ length: Math.floor(planned / CHOICE_STEP_MINUTES) }, (_, index) => ({
          minutes: (index + 1) * CHOICE_STEP_MINUTES,
        })).filter(({ minutes }) => minutes >= SHORTEST_CHOICE_MINUTES);
  const byLength = new Map([[advised.durationMin, advised]]);
  for (const choice of tries) {
    const adapted = adaptSession(session, lever, thresholds, choice);
    const minutes = adapted?.durationMin;
    if (adapted && minutes && minutes < planned && !byLength.has(minutes)) {
      byLength.set(minutes, adapted);
    }
  }
  const choices = [...byLength.values()].sort((a, b) => a.durationMin! - b.durationMin!);
  return choices.length > 1 ? choices : [];
}
