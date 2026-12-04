import type { ActivityType, SessionIntensity } from '@prisma/client';
import { intensityLabelsIn } from '@sharpit/app/lib/planned-session/sessions';
import { intlTag, type AthleteLocale } from '@sharpit/shared/locale';

/**
 * The words of the pushes about planned sessions — done (E1) and missed (F1). Computed from the
 * numbers alone: instant, free, never invented. The voice is a coach's who knows the athlete —
 * warm and plain, never a cheerleader's.
 */

/** A planned session a synced activity just counted for. */
export type CountedSession = {
  /** Planned duration, minutes. */
  plannedMin: number | null;
  /** Recorded duration of the linked activity, seconds. */
  doneSec: number | null;
};

/** What a session is, enough to name it. */
export type SessionKind = {
  type: ActivityType;
  intensity: SessionIntensity | null;
};

/** The next planned session still to do. */
export type NextPlannedSession = SessionKind & {
  /** YYYY-MM-DD */
  day: string;
};

/** This week's sessions: done out of all planned. */
export type WeekProgress = { done: number; planned: number };

/** A session of yesterday that no activity counted for. */
export type MissedSession = SessionKind & {
  brickGroupId: string | null;
};

const DAY_MS = 24 * 3600 * 1000;

/** How far from the planned time the share is worth a word. */
const SHORT_OF_PLAN = 80;
const BEYOND_PLAN = 120;

/** The words of these pushes in one language. French is said « ton vélo seuil », English « your threshold ride ». */
type AlertWords = {
  /** The sport as named alone: « course », « run ». */
  sport: Record<ActivityType, string>;
  /** « ta course seuil » / « your threshold run ». */
  sessionName: (sport: ActivityType, intensity: string) => string;
  /** The catch-up label: « Course seuil » / « Threshold run ». */
  sessionLabel: (sport: ActivityType, intensity: string) => string;
  inTheBag: (count: number) => string;
  ofPlan: (share: number) => string;
  shortOfPlan: string;
  beyondPlan: string;
  weekDone: (planned: number) => string;
  weekSoFar: (done: number, planned: number) => string;
  nothingNext: string;
  today: string;
  tomorrow: string;
  later: string;
  onDate: (date: string) => string;
  seeYou: (when: string, session: string) => string;
  targetWithin: string;
  targetAbove: string;
  missedTitle: string;
  missedBody: (subject: string) => string;
  brickMissed: (chain: string) => string;
  manyMissed: (count: number) => string;
  oneMissed: (session: string) => string;
};

/** The sport with its possessive, as said aloud: « ton vélo », « ta course ». */
const SPORT_WITH_POSSESSIVE: Record<ActivityType, string> = {
  RUN: 'ta course',
  BIKE: 'ton vélo',
  SWIM: 'ta natation',
  STRENGTH: 'ta séance de muscu',
  TRIATHLON: 'ton triathlon',
  HIKE: 'ta rando',
  OTHER: 'ta séance',
};

const SESSION_NOUN_EN: Record<ActivityType, string> = {
  RUN: 'run',
  BIKE: 'ride',
  SWIM: 'swim',
  STRENGTH: 'strength session',
  TRIATHLON: 'triathlon',
  HIKE: 'hike',
  OTHER: 'session',
};

const WORDS: Record<AthleteLocale, AlertWords> = {
  fr: {
    sport: {
      RUN: 'course',
      BIKE: 'vélo',
      SWIM: 'natation',
      STRENGTH: 'muscu',
      TRIATHLON: 'triathlon',
      HIKE: 'rando',
      OTHER: 'séance',
    },
    sessionName: (sport, intensity) =>
      `${SPORT_WITH_POSSESSIVE[sport]}${intensity ? ` ${intensity}` : ''}`,
    sessionLabel: (sport, intensity) =>
      capitalize(`${WORDS.fr.sport[sport]}${intensity ? ` ${intensity}` : ''}`),
    inTheBag: (count) =>
      count > 1 ? `✅ ${count} séances dans la boîte` : '✅ Séance dans la boîte',
    ofPlan: (share) => `${share} % du plan`,
    shortOfPlan: 'Plus court que prévu, mais c’est fait.',
    beyondPlan: 'Plus long que prévu : récupère bien.',
    weekDone: (planned) => `Semaine bouclée : ${planned} sur ${planned}.`,
    weekSoFar: (done, planned) => `${done} sur ${planned} cette semaine.`,
    nothingNext: 'Rien d’autre de prévu : profite de ta récup.',
    today: 'aujourd’hui',
    tomorrow: 'demain',
    later: 'plus tard aujourd’hui',
    onDate: (date) => `le ${date}`,
    seeYou: (when, session) => `${capitalize(when)} : ${session}.`,
    targetWithin: 'Cible d’effort du jour atteinte.',
    targetAbove: 'Cible d’effort du jour dépassée.',
    missedTitle: 'Dommage pour hier',
    missedBody: (subject) => `${capitalize(subject)}. On réorganise ta semaine ensemble ?`,
    brickMissed: (chain) => `ton enchaînement ${chain} n’a pas eu lieu`,
    manyMissed: (count) => `tes ${count} séances n’ont pas eu lieu`,
    oneMissed: (session) => `${session} n’a pas eu lieu`,
  },
  en: {
    sport: {
      RUN: 'run',
      BIKE: 'bike',
      SWIM: 'swim',
      STRENGTH: 'strength',
      TRIATHLON: 'triathlon',
      HIKE: 'hike',
      OTHER: 'session',
    },
    sessionName: (sport, intensity) =>
      `your ${intensity ? `${intensity} ` : ''}${SESSION_NOUN_EN[sport]}`,
    sessionLabel: (sport, intensity) =>
      capitalize(`${intensity ? `${intensity} ` : ''}${SESSION_NOUN_EN[sport]}`),
    inTheBag: (count) => (count > 1 ? `✅ ${count} sessions in the bag` : '✅ Session in the bag'),
    ofPlan: (share) => `${share}% of the plan`,
    shortOfPlan: 'Shorter than planned, but it’s done.',
    beyondPlan: 'Longer than planned: recover well.',
    weekDone: (planned) => `Week wrapped up: ${planned} of ${planned}.`,
    weekSoFar: (done, planned) => `${done} of ${planned} this week.`,
    nothingNext: 'Nothing else planned: enjoy the recovery.',
    today: 'today',
    tomorrow: 'tomorrow',
    later: 'later today',
    onDate: (date) => `on ${date}`,
    seeYou: (when, session) => `${capitalize(when)}: ${session}.`,
    targetWithin: 'Today’s effort target reached.',
    targetAbove: 'Today’s effort target passed.',
    missedTitle: 'Shame about yesterday',
    missedBody: (subject) => `${capitalize(subject)}. Shall we rework your week together?`,
    brickMissed: (chain) => `your ${chain} brick didn’t happen`,
    manyMissed: (count) => `your ${count} sessions didn’t happen`,
    oneMissed: (session) => `${session} didn’t happen`,
  },
};

/**
 * « Séance dans la boîte · 92 % du plan » / « 3 sur 5 cette semaine. Demain : ton vélo
 * endurance. » The share is the recorded time against the planned time, the one measure every
 * source and every sport has. One remark before what comes next, so the body stays short: a word
 * when the share sits well off the plan, else the day's target reached by the same sync, else the
 * week's count — the outcome the plan is measured by.
 */
export function sessionDoneAlert(
  counted: readonly CountedSession[],
  next: NextPlannedSession | null,
  today: string,
  { week = null, target = null }: { week?: WeekProgress | null; target?: string | null } = {},
  locale: AthleteLocale = 'fr',
): { title: string; body: string } {
  const words = WORDS[locale];
  const lead = words.inTheBag(counted.length);
  const share = planShare(counted);
  const remark = shareRemark(share, words) ?? target ?? weekLine(week, words);
  return {
    title: share === null ? lead : `${lead} · ${words.ofPlan(share)}`,
    body: [remark, nextSessionLine(next, today, locale)].filter(Boolean).join(' '),
  };
}

/** The day's target, said inside « Séance dans la boîte » when the same sync reached it. */
export function targetStrainLine(status: 'within' | 'above', locale: AthleteLocale = 'fr'): string {
  const words = WORDS[locale];
  return status === 'above' ? words.targetAbove : words.targetWithin;
}

/** « Dommage pour hier » / « Ta course seuil n’a pas eu lieu. On réorganise ta semaine ensemble ? » */
export function missedSessionAlert(
  missed: readonly MissedSession[],
  locale: AthleteLocale = 'fr',
): {
  title: string;
  body: string;
} {
  const words = WORDS[locale];
  return { title: words.missedTitle, body: words.missedBody(missedSubject(missed, locale)) };
}

/** What the coach is asked when the athlete taps through, as « Rattraper ma semaine » names it. */
export function missedSessionLabel(
  missed: readonly MissedSession[],
  locale: AthleteLocale = 'fr',
): string {
  if (isOneBrick(missed)) {
    return `Brick ${brickChain(missed, locale)}`;
  }
  return sessionLabel(missed[0], locale);
}

/** « Course seuil » / « Threshold run »: a session named on its own, as a title. */
export function sessionLabel(session: SessionKind, locale: AthleteLocale = 'fr'): string {
  return WORDS[locale].sessionLabel(session.type, intensityWord(session, locale));
}

/** Recorded over planned time, in percent; null when no session had both. */
export function planShare(counted: readonly CountedSession[]): number | null {
  const measured = counted.filter(
    (session) => (session.plannedMin ?? 0) > 0 && (session.doneSec ?? 0) > 0,
  );
  if (measured.length === 0) {
    return null;
  }
  const plannedSec = measured.reduce((sum, session) => sum + (session.plannedMin ?? 0) * 60, 0);
  const doneSec = measured.reduce((sum, session) => sum + (session.doneSec ?? 0), 0);
  return Math.round((doneSec / plannedSec) * 100);
}

/** « ton vélo endurance », « your VO2max run » — the sport and the intensity when planned. */
export function sessionName(session: SessionKind, locale: AthleteLocale = 'fr'): string {
  return WORDS[locale].sessionName(session.type, intensityWord(session, locale));
}

/** « seuil », « VO2max »; nothing for strength, whose intensity is not said. */
function intensityWord(session: SessionKind, locale: AthleteLocale): string {
  if (!session.intensity || session.type === 'STRENGTH') {
    return '';
  }
  // Lower-cased mid-sentence, except an acronym's capitals (VO2max).
  return intensityLabelsIn[locale][session.intensity].replace(/^[A-Z](?![A-Z0-9])/, (letter) =>
    letter.toLowerCase(),
  );
}

/** « aujourd’hui », « demain », « jeudi » within the week, « le 12 oct. » beyond. */
export function relativeDay(day: string, today: string, locale: AthleteLocale = 'fr'): string {
  const words = WORDS[locale];
  const date = new Date(`${day}T12:00:00.000Z`);
  const days = Math.round((date.getTime() - new Date(`${today}T12:00:00.000Z`).getTime()) / DAY_MS);
  if (days <= 0) {
    return words.today;
  }
  if (days === 1) {
    return words.tomorrow;
  }
  if (days < 7) {
    const weekday = new Intl.DateTimeFormat(intlTag(locale), { weekday: 'long', timeZone: 'UTC' });
    return weekday.format(date);
  }
  const short = new Intl.DateTimeFormat(intlTag(locale), {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(date);
  return words.onDate(short);
}

function shareRemark(share: number | null, words: AlertWords): string | null {
  if (share === null) {
    return null;
  }
  if (share < SHORT_OF_PLAN) {
    return words.shortOfPlan;
  }
  return share > BEYOND_PLAN ? words.beyondPlan : null;
}

/** Said once the week holds more than one session: one out of one says nothing. */
function weekLine(week: WeekProgress | null, words: AlertWords): string | null {
  if (!week || week.planned < 2) {
    return null;
  }
  return week.done >= week.planned
    ? words.weekDone(week.planned)
    : words.weekSoFar(week.done, week.planned);
}

function nextSessionLine(
  next: NextPlannedSession | null,
  today: string,
  locale: AthleteLocale,
): string {
  const words = WORDS[locale];
  if (!next) {
    return words.nothingNext;
  }
  const day = relativeDay(next.day, today, locale);
  const when = day === words.today ? words.later : day;
  return words.seeYou(when, sessionName(next, locale));
}

function missedSubject(missed: readonly MissedSession[], locale: AthleteLocale): string {
  const words = WORDS[locale];
  if (isOneBrick(missed)) {
    return words.brickMissed(brickChain(missed, locale));
  }
  if (missed.length > 1) {
    return words.manyMissed(missed.length);
  }
  return words.oneMissed(sessionName(missed[0], locale));
}

function brickChain(missed: readonly MissedSession[], locale: AthleteLocale): string {
  return missed.map((leg) => WORDS[locale].sport[leg.type]).join(' → ');
}

function isOneBrick(missed: readonly MissedSession[]): boolean {
  const [first] = missed;
  return (
    missed.length > 1 &&
    !!first?.brickGroupId &&
    missed.every((leg) => leg.brickGroupId === first.brickGroupId)
  );
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
