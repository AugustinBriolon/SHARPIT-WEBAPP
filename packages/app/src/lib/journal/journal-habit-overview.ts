/**
 * Every habit noted, whether or not something came of it (ADR-260): what was compared and by how
 * much, what changes nothing, what cannot be compared yet. The findings only hold what passes the
 * statistical bar; for most journals that is nothing, and an empty page says less than it knows.
 *
 * No new statistic: the contrasts are `compareFactorOutcome`'s, and only a net finding is sure.
 */

import {
  MIN_ABS_DELTA,
  MIN_N_PER_GROUP_HIGH,
  OUTCOMES,
  collectFactorIds,
  inseparableFactorGroups,
  relativeEffectForFinding,
  testableEffects,
  type FactorOutcomeEffect,
  type JournalAnalysisDay,
  type JournalHabitAnalysisOptions,
  type JournalHabitFinding,
  type JournalOutcomeKey,
} from '@sharpit/app/lib/journal/journal-habit-analysis';
import { habitOutcomePlausibility } from '@sharpit/app/lib/journal/journal-habit-priors';

export type HabitContrast = {
  factorId: string;
  /** Habits the days cannot tell apart from this one. */
  companionFactorIds: readonly string[];
  outcome: JournalOutcomeKey;
  medianYes: number;
  medianNo: number;
  yesValues: number[];
  noValues: number[];
  isSure: boolean;
  /** Worth following while nothing is sure: wide enough, plausible, and the least likely chance. */
  isLead: boolean;
};

export type JournalHabitOverview = {
  compared: number;
  contrasts: HabitContrast[];
  flat: string[];
  uncompared: Array<{ factorId: string; nYes: number; nNo: number }>;
};

/** Under this gap, mornings with and without are alike. */
export const MIN_SHOWN_DELTA: Record<JournalOutcomeKey, number> = {
  sleepMinutes: 20,
  recoveryScore: 7.5,
  bodyBattery: 7.5,
};

/** Laxer than a finding's own bar: a lead is only said « to confirm ». */
const LEAD_MAX_CHANCE = 0.1;

/** A habit answered fewer times than this is not yet followed. */
const MIN_ANSWERS = 3;

const keyOf = (effect: { factorId: string; outcome: JournalOutcomeKey }) =>
  `${effect.factorId}:${effect.outcome}`;

function pickLead(effects: readonly FactorOutcomeEffect[]): FactorOutcomeEffect | null {
  const candidates = effects.filter(
    (effect) =>
      effect.absDelta >= MIN_ABS_DELTA[effect.outcome] &&
      effect.pValue <= LEAD_MAX_CHANCE &&
      habitOutcomePlausibility(effect.factorId, effect.outcome) !== 'exploratory',
  );
  return [...candidates].sort((a, b) => a.pValue - b.pValue)[0] ?? null;
}

/** One voice per group of inseparable habits: a sure one first, then the widest gap. */
function speakers(
  effects: readonly FactorOutcomeEffect[],
  groups: readonly string[][],
  sure: ReadonlySet<string>,
): Map<string, readonly string[]> {
  const rank = (factorId: string) =>
    Math.max(
      ...effects
        .filter((effect) => effect.factorId === factorId)
        .map((effect) => relativeEffectForFinding(effect) + (sure.has(keyOf(effect)) ? 1_000 : 0)),
    );
  const companions = new Map<string, readonly string[]>();
  for (const factorId of new Set(effects.map((effect) => effect.factorId))) {
    const group = (groups.find((ids) => ids.includes(factorId)) ?? [factorId]).filter((id) =>
      effects.some((effect) => effect.factorId === id),
    );
    const speaker = group.reduce((best, id) => (rank(id) > rank(best) ? id : best));
    companions.set(
      speaker,
      group.filter((id) => id !== speaker),
    );
  }
  return companions;
}

function countAnswers(days: readonly JournalAnalysisDay[], factorId: string) {
  const answers = days.map((day) => day.factors[factorId] ?? null);
  return {
    factorId,
    nYes: answers.filter((answer) => answer === 'yes').length,
    nNo: answers.filter((answer) => answer === 'no').length,
  };
}

export function buildJournalHabitOverview(
  days: readonly JournalAnalysisDay[],
  options: JournalHabitAnalysisOptions,
  findings: readonly JournalHabitFinding[],
): JournalHabitOverview {
  const factorIds = collectFactorIds(days);
  const found = new Set(findings.map(keyOf));
  const sure = new Set(findings.filter((finding) => finding.confidence === 'high').map(keyOf));
  const effects = testableEffects(days, factorIds, options).filter(
    (effect) =>
      found.has(keyOf(effect)) || Math.min(effect.nYes, effect.nNo) >= MIN_N_PER_GROUP_HIGH,
  );
  const compared = new Set(effects.map((effect) => effect.factorId));
  const companions = speakers(effects, inseparableFactorGroups(days, factorIds), sure);

  // Body Battery says much of what recovery says: only when something came of it.
  const shown = effects.filter(
    (effect) =>
      companions.has(effect.factorId) &&
      (found.has(keyOf(effect)) ||
        (effect.outcome !== 'bodyBattery' && effect.absDelta >= MIN_SHOWN_DELTA[effect.outcome])),
  );
  const lead = sure.size === 0 ? pickLead(shown) : null;
  const spokenFor = new Set(
    shown.flatMap((effect) => [effect.factorId, ...companions.get(effect.factorId)!]),
  );

  return {
    compared: compared.size,
    contrasts: [...shown]
      .sort(
        (a, b) =>
          OUTCOMES.indexOf(a.outcome) - OUTCOMES.indexOf(b.outcome) ||
          relativeEffectForFinding(b) - relativeEffectForFinding(a),
      )
      .map((effect) => ({
        factorId: effect.factorId,
        companionFactorIds: companions.get(effect.factorId)!,
        outcome: effect.outcome,
        medianYes: effect.medianYes,
        medianNo: effect.medianNo,
        yesValues: effect.yesValues,
        noValues: effect.noValues,
        isSure: sure.has(keyOf(effect)),
        isLead: effect === lead,
      })),
    flat: [...compared].filter((factorId) => !spokenFor.has(factorId)),
    // Never once « yes » is a symptom that did not come, not a habit to compare.
    uncompared: factorIds
      .filter((factorId) => !compared.has(factorId))
      .map((factorId) => countAnswers(days, factorId))
      .filter(({ nYes, nNo }) => nYes > 0 && nYes + nNo >= MIN_ANSWERS),
  };
}
