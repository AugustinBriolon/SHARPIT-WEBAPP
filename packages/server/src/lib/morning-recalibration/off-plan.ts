import type { ActivityType, SessionIntensity } from '@prisma/client';
import type { MorningLever } from '@sharpit/app/lib/decision-memory/types';
import {
  isEnduranceMorningSport,
  isStrengthLikeMorningSport,
} from '@sharpit/app/lib/morning-recalibration/sport-intensity-labels';
import { isHardIntensity } from '@sharpit/app/lib/planned-session/endurance/session-dose';

/**
 * What the athlete did beside the plan, and what it leaves of the sessions after it (ADR-227): a
 * run and a football match before a planned strength session are the day's training. Pure.
 */

export type OffPlanEffort = {
  type: ActivityType;
  /** The sport as the watch named it (ADR-224), for a match or a ski day. */
  sport: string | null;
  minutes: number;
  load: number;
};

export type OffPlan = {
  today: readonly OffPlanEffort[];
  yesterday: readonly OffPlanEffort[];
  /** The load of a day the athlete trains, over four weeks: what « a lot » is for them. */
  usualDay: number;
};

/** A walk to the shops or a commute changes nothing. */
const COUNTED_LOAD = 15;
/** Share of a usual training day from which the session left is lightened, then only a reminder. */
const EASED_FROM = 0.5;
const SPARED_FROM = 1.2;
/** Load an hour above which an outing was hard, whatever it was called: threshold is 100. */
const HARD_PER_HOUR = 70;
const HARD_MIN_MINUTES = 20;
/** With no history, a day of about an hour of endurance. */
const DEFAULT_USUAL_DAY = 50;

const NOUNS: Partial<Record<string, string>> = {
  soccer: 'foot',
  indoor_soccer: 'foot',
  tennis: 'tennis',
  padel: 'padel',
  badminton: 'badminton',
  squash: 'squash',
  table_tennis: 'ping-pong',
  basketball: 'basket',
  handball: 'handball',
  volleyball: 'volley',
  rugby: 'rugby',
  hockey: 'hockey',
  resort_skiing: 'ski',
  resort_skiing_snowboarding: 'ski',
  backcountry_skiing: 'ski',
  cross_country_skiing: 'ski',
  indoor_climbing: 'escalade',
  rock_climbing: 'escalade',
  bouldering: 'escalade',
  rowing: 'aviron',
  indoor_rowing: 'aviron',
  boxing: 'boxe',
};
const TYPE_NOUNS: Record<ActivityType, string> = {
  RUN: 'course',
  BIKE: 'vélo',
  SWIM: 'natation',
  STRENGTH: 'renfo',
  TRIATHLON: 'triathlon',
  HIKE: 'marche',
  OTHER: 'sport',
};

const nounOf = ({ type, sport }: OffPlanEffort) => (sport && NOUNS[sport]) ?? TYPE_NOUNS[type];
const counted = (efforts: readonly OffPlanEffort[]) =>
  efforts.filter((effort) => effort.load >= COUNTED_LOAD);
export const isHardEffort = ({ minutes, load }: OffPlanEffort) =>
  minutes >= HARD_MIN_MINUTES && (load / minutes) * 60 >= HARD_PER_HOUR;

/** What a translated sentence takes in one piece (`translate-copy`). */
const SAID_MAX = 40;

/** « 26 min de course et 30 min de foot »; past two, or too long to say, the minutes together. */
function said(efforts: readonly OffPlanEffort[]): string {
  const parts = efforts.map((effort) => `${Math.round(effort.minutes)} min de ${nounOf(effort)}`);
  const both = parts.join(' et ');
  if (parts.length <= 2 && both.length <= SAID_MAX) {
    return both;
  }
  const minutes = efforts.reduce((sum, effort) => sum + effort.minutes, 0);
  return `${Math.round(minutes)} min de sport`;
}

/** Legs are spared by a swim or an upper-body day only. */
const tiresLegs = ({ type }: OffPlanEffort) => type !== 'SWIM' && type !== 'STRENGTH';

export type OffPlanChoice = { lever: MorningLever; why: string };

/** What the efforts beside the plan leave of a session still to do; null when they leave it whole. */
export function offPlanChoice(
  session: { type: ActivityType; intensity: SessionIntensity | null },
  offPlan: OffPlan,
): OffPlanChoice | null {
  const isStrength = isStrengthLikeMorningSport(session.type);
  if (!isStrength && !isEnduranceMorningSport(session.type)) {
    return null;
  }
  const isHard = isHardIntensity(session.intensity);
  const today = counted(offPlan.today);
  const load = today.reduce((sum, effort) => sum + effort.load, 0);
  const share = load / (offPlan.usualDay > 0 ? offPlan.usualDay : DEFAULT_USUAL_DAY);
  if (today.length > 0 && share >= EASED_FROM) {
    const done = `Déjà ${said(today)} aujourd’hui.`;
    if (share >= SPARED_FROM) {
      return {
        lever: 'REST',
        why: isStrength
          ? `${done} Garde un renfo court et léger, ou laisse-le.`
          : `${done} Garde une sortie courte en récupération, ou laisse-la.`,
      };
    }
    if (isStrength) {
      return {
        lever: 'EASE',
        why: today.some(tiresLegs)
          ? `${done} Moins de séries et des charges plus légères : tes jambes ont travaillé.`
          : `${done} Moins de séries et des charges plus légères suffisent.`,
      };
    }
    return {
      lever: 'EASE',
      why: isHard
        ? `${done} L’intensité est faite : la sortie reste, facile et plus courte.`
        : `${done} La sortie reste, plus courte et en récupération.`,
    };
  }
  const hardYesterday = counted(offPlan.yesterday).filter(isHardEffort);
  if (isHard && hardYesterday.length > 0) {
    return {
      lever: 'EASE',
      why: `Hier, tes ${said(hardYesterday)} étaient intenses. La sortie d’aujourd’hui reste, facile.`,
    };
  }
  return null;
}
