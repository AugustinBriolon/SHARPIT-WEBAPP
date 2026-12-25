/**
 * Which change, if any, today's session deserves (ADR-200). Never auto-applied.
 *
 * Easing follows the day's verdict, and how far it goes follows the body: one signal back trims
 * the work, a body that has not recovered takes it out. Raising takes proof: a verdict to train
 * hard, and every signal read in the athlete's own range.
 */

import type { SessionIntensity } from '@prisma/client';
import { isSet } from '@sharpit/shared/value';
import type { BodySignal, MorningLever } from '@sharpit/app/lib/decision-memory/types';
import {
  isEnduranceMorningSport,
  isStrengthLikeMorningSport,
} from '@sharpit/app/lib/morning-recalibration/sport-intensity-labels';
import type { AthleteThresholds } from '@sharpit/app/lib/planned-session/endurance/endurance-targets';
import { isHardIntensity } from '@sharpit/app/lib/planned-session/endurance/session-dose';
import {
  adaptSession,
  type AdaptedSession,
  type SessionToAdapt,
} from '@sharpit/server/lib/morning-recalibration/adapt-session';
import { supportsMoreWork } from '@sharpit/server/lib/morning-recalibration/body-signals';
import { offPlanChoice, type OffPlan } from '@sharpit/server/lib/morning-recalibration/off-plan';

export type MorningRecalibrationDirection = 'DOWN' | 'UP';

export type MorningRecalibrationSessionInput = SessionToAdapt & {
  id: string;
  completed: boolean;
  activityId: string | null;
};

export type MorningRecalibrationDecisionInput = {
  overallVerdict: string | null;
  confidenceTier: string | null;
  fatigueTrainingCapacity?: string | null;
};

export type MorningRecalibrationProposal = {
  sessionId: string;
  direction: MorningRecalibrationDirection;
  lever: MorningLever;
  from: MorningRecalibrationSessionInput & { intensity: SessionIntensity };
  to: AdaptedSession;
  why: string;
  evidence: readonly BodySignal[];
};

const PROTECT_VERDICTS = new Set(['RECOVER', 'CAUTION']);

type Choice = { direction: MorningRecalibrationDirection; lever: MorningLever; why: string };

const down = (lever: MorningLever, why: string): Choice => ({ direction: 'DOWN', lever, why });
const up = (lever: MorningLever, why: string): Choice => ({ direction: 'UP', lever, why });

const isLow = (signals: readonly BodySignal[], key: BodySignal['key']): boolean =>
  signals.some((signal) => signal.key === key && signal.status === 'LOW');

function easingFor(
  session: MorningRecalibrationSessionInput,
  decision: MorningRecalibrationDecisionInput,
  signals: readonly BodySignal[],
): Choice | null {
  const { overallVerdict: verdict, fatigueTrainingCapacity: capacity } = decision;
  const isStrength = isStrengthLikeMorningSport(session.type);
  const isHard = isHardIntensity(session.intensity);
  if (capacity === 'REST_ONLY') {
    return down(
      'REST',
      isStrength
        ? 'Capacité du jour limitée au repos. Garder mobilité / technique légère, pas de charges.'
        : 'Capacité du jour limitée au repos. La séance prévue est trop exigeante.',
    );
  }
  if (PROTECT_VERDICTS.has(verdict ?? '') || (isHard && capacity === 'LIGHT_ONLY')) {
    return down(
      'EASE',
      isStrength
        ? 'Ton corps n’a pas récupéré. Moins de séries et des charges plus légères gardent le geste sans ajouter de fatigue.'
        : isHard
          ? 'Ton corps n’a pas récupéré. Le travail dur sort de la séance, la sortie reste, facile et plus courte.'
          : 'Garder la sortie, un quart plus courte et en récupération, pour récupérer sans perdre le fil.',
    );
  }
  if (verdict === 'TRAIN_EASY' && isHard) {
    return isLow(signals, 'HRV_TREND')
      ? down(
          'EASE',
          'Ta VFC est sous ta plage depuis plusieurs jours. Le travail dur attendra qu’elle remonte.',
        )
      : down(
          'TRIM_WORK',
          'Un signal est en retrait. La séance garde son intensité, avec moins de travail.',
        );
  }
  return null;
}

function raiseFor(
  session: MorningRecalibrationSessionInput,
  decision: MorningRecalibrationDecisionInput,
  signals: readonly BodySignal[],
): Choice | null {
  if (
    decision.overallVerdict !== 'TRAIN_HARD' ||
    decision.confidenceTier === 'LOW' ||
    isHardIntensity(session.intensity) ||
    !supportsMoreWork(signals)
  ) {
    return null;
  }
  if (isStrengthLikeMorningSport(session.type)) {
    return up(
      'ADD_WORK',
      'Tous tes signaux sont dans ta plage. Une série de plus sur les exercices principaux, à la même charge.',
    );
  }
  return session.intensity === 'RECOVERY'
    ? up(
        'RAISE',
        'Tous tes signaux sont dans ta plage. Ta récupération peut devenir une sortie en endurance.',
      )
    : up(
        'ADD_WORK',
        'Tous tes signaux sont dans ta plage. Des blocs au tempo entrent dans ta sortie, sans l’allonger.',
      );
}

/** A race is not a session to rewrite on its morning. */
function isAdaptable(
  session: MorningRecalibrationSessionInput | null,
): session is MorningRecalibrationSessionInput & { intensity: SessionIntensity } {
  return (
    isSet(session) &&
    !session.completed &&
    !session.activityId &&
    isSet(session.intensity) &&
    session.intensity !== 'RACE' &&
    (isEnduranceMorningSport(session.type) || isStrengthLikeMorningSport(session.type))
  );
}

const EASING_ORDER: readonly MorningLever[] = ['TRIM_WORK', 'EASE', 'REST'];

/** Of two reasons to ease, the one that takes the most off; what was done, when they agree. */
function heavier(beside: Choice | null, body: Choice | null): Choice | null {
  if (!beside || !body) {
    return beside ?? body;
  }
  return EASING_ORDER.indexOf(body.lever) > EASING_ORDER.indexOf(beside.lever) ? body : beside;
}

/** Pure evaluator — null when the session is best left as planned. */
export function evaluateMorningSessionRecalibration(input: {
  session: MorningRecalibrationSessionInput | null;
  decision: MorningRecalibrationDecisionInput | null;
  signals: readonly BodySignal[];
  thresholds: AthleteThresholds;
  /** False when the day or the next already holds hard work, or a rule of the plan forbids it. */
  mayRaise?: boolean;
  /** What was done beside the plan today and yesterday (ADR-227). */
  offPlan?: OffPlan | null;
}): MorningRecalibrationProposal | null {
  const { session, decision, signals, thresholds, mayRaise = true, offPlan } = input;
  if (!isAdaptable(session)) {
    return null;
  }
  const beside = offPlan ? offPlanChoice(session, offPlan) : null;
  // The body's reading needs a verdict; what the athlete just did speaks without one.
  const isRead = decision?.overallVerdict && decision.confidenceTier !== 'INSUFFICIENT';
  const easing = isRead ? easingFor(session, decision, signals) : null;
  const eased = heavier(beside && down(beside.lever, beside.why), easing);
  const raised =
    isRead && mayRaise && !offPlan?.today.length ? raiseFor(session, decision, signals) : null;
  const choice = eased ?? raised;
  const to = choice && adaptSession(session, choice.lever, thresholds);
  return to
    ? {
        sessionId: session.id,
        direction: choice.direction,
        lever: choice.lever,
        from: session,
        to,
        why: choice.why,
        evidence: signals,
      }
    : null;
}
