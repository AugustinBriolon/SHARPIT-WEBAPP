import type { GateContext } from '@sharpit/app/lib/plan-gate/types';
import type { AthleteLocale } from '@sharpit/shared/locale';
import type { ZoneCondition } from '@sharpit/app/lib/physical-health/sensitive-zones';
import { limitingSignals } from '@sharpit/server/lib/plan-gate/rules/physical-health';

const COPY = {
  fr: {
    zone: (name: string, level: string) =>
      `${name}${level} : aucune séance pour l’instant, ta sécurité d’abord. Vois un médecin ou un kiné, puis dis-moi quand ça va mieux. Si ce n’est pas si fort, corrige ta réponse.`,
    sign: 'Tu as signalé un signe d’alerte après une séance : aucune séance avant d’avoir vu un médecin. Ensuite, mets ta santé à jour dans Toi.',
    body: 'Ton corps',
    status: 'Tu as dit être malade, blessé ou en pause : aucune séance pour l’instant.',
    days: 'Aucun de tes jours libres ne tient une séance cette semaine. Ajoute un jour ou plus de temps.',
  },
  en: {
    zone: (name: string, level: string) =>
      `${name}${level}: no session for now, your safety comes first. See a doctor or a physio, then tell me when it is better. If it is not that strong, correct your answer.`,
    sign: 'You reported a warning sign after a session: no session before a doctor has seen you. Then update your health in You.',
    body: 'Your body',
    status: 'You said you are ill, injured or on a break: no session for now.',
    days: 'None of your free days holds a session this week. Add a day or more time.',
  },
};

const severityOf = (zone: ZoneCondition) => zone.severity ?? 0;

/** Why a week holds nothing, in the athlete's words: an empty week said nothing before (ADR-241). */
export function emptyWeekReason(gate: GateContext, locale: AthleteLocale): string {
  const copy = COPY[locale === 'en' ? 'en' : 'fr'];
  if (gate.healthStopped) {
    return copy.sign;
  }
  const signals = gate.physicalHealth
    ? limitingSignals(gate.physicalHealth, gate.trainingZones, gate.now)
    : null;
  if (signals?.trainingBlockedByCondition || signals?.aggregateTrainingCapacity === 'UNABLE') {
    const zones = [...(gate.trainingZones ?? []), ...(gate.physicalHealth?.conditions ?? [])];
    const worst = [...zones].sort((a, b) => severityOf(b) - severityOf(a))[0] as
      ZoneCondition | undefined;
    const name = worst?.title ?? worst?.label ?? worst?.bodyRegion ?? copy.body;
    return copy.zone(name, worst?.severity ? ` (${Math.round(worst.severity)}/10)` : '');
  }
  const status = gate.activityStatus?.status;
  return status && status !== 'active' ? copy.status : copy.days;
}
