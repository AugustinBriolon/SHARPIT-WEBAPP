import type { ActivityType, PlanPhase, SessionIntensity } from '@prisma/client';
import type { AthleteLocale } from '@sharpit/shared/locale';
import { intensityLabelsIn } from '@sharpit/app/lib/planned-session/sessions';

/**
 * The words of a built week (ADR-201): written from what the engine decided, so they cannot
 * say what the week does not do. Short on purpose — the title and the steps carry the session.
 */

export type SessionRole = 'hard' | 'long' | 'easy' | 'recovery' | 'strength' | 'mobility';

const SPORT: Record<AthleteLocale, Record<ActivityType, string>> = {
  fr: {
    RUN: 'Course',
    BIKE: 'Vélo',
    SWIM: 'Natation',
    STRENGTH: 'Renfo',
  } as Record<ActivityType, string>,
  en: {
    RUN: 'Run',
    BIKE: 'Ride',
    SWIM: 'Swim',
    STRENGTH: 'Strength',
  } as Record<ActivityType, string>,
};

const TEXT = {
  fr: {
    long: 'Sortie longue',
    longSwim: 'Séance longue',
    brickRun: 'Course · Enchaînement',
    hike: 'Randonnée',
    hikeWhy: 'Sortie longue à pied, facile : du temps en mouvement sans coût de récupération.',
    brickWhy: 'Courir juste après le vélo : la transition se travaille comme le reste.',
    doubleWhy: 'Deuxième séance courte et facile : du volume sans fatigue de plus.',
    strength: 'Renfo · Force et prévention',
    mobility: 'Mobilité · Amplitude',
    focus: {
      full: 'Renfo · Force et prévention',
      lower: 'Renfo · Bas du corps',
      upper: 'Renfo · Haut du corps et gainage',
      hips: 'Mobilité · Hanches et jambes',
      spine: 'Mobilité · Dos et épaules',
    } as Record<string, string>,
    hard: (what: string, best: boolean) =>
      best
        ? `Séance clé : ${what}, dans le sport où tu tiens le mieux tes séances.`
        : `Séance clé : ${what}, loin des autres séances dures.`,
    longWhy: 'Séance clé : le volume long construit le moteur aérobie.',
    moreWork: 'Tes dernières séances dures t’ont paru faciles : celle-ci en demande un peu plus.',
    longRace: (blocks: string) =>
      `Séance clé : ${blocks} à l’effort de ta course, sur des jambes déjà entamées.`,
    easy: 'Volume facile pour assimiler les séances clés.',
    easyAlone: 'Volume facile : l’endurance se construit à allure confortable.',
    recovery: 'Récupération active au lendemain d’une séance dure.',
    strengthWhy: 'Renfo pour protéger les tendons, hors des jours durs.',
    mobilityWhy: 'Amplitude tenue, ce que les contraintes du jour permettent.',
    reminder: 'Rappel d’allure',
    eve: 'Activation',
    reminderWhy: (blocks: string) =>
      `${blocks} à l’effort de ta course, le reste facile : un rappel, pas un entraînement.`,
    reminderEasyWhy: 'Court et facile : garder les sensations avant ta course.',
    eveWhy: 'Quelques minutes pour réveiller les jambes. Arrête-toi avec l’envie d’en faire plus.',
    phase: {
      BASE: 'Base',
      BUILD: 'Développement',
      PEAK: 'Pic',
      TAPER: 'Affûtage',
      RACE: 'Course',
    } as Record<PlanPhase, string>,
    week: 'Semaine',
    summary: (head: string, sessions: number, keys: number, load: number, light: boolean) =>
      `${head} : ${sessions} séance${sessions > 1 ? 's' : ''} dont ${keys} clé${keys > 1 ? 's' : ''}, environ ${load} de charge${light ? ', semaine allégée' : ''}.`,
  },
  en: {
    long: 'Long outing',
    longSwim: 'Long session',
    brickRun: 'Run · Off the bike',
    hike: 'Hike',
    hikeWhy: 'A long, easy outing on foot: time on your feet at no recovery cost.',
    brickWhy: 'Running straight off the bike: the transition is trained like the rest.',
    doubleWhy: 'A short, easy second session: volume without more fatigue.',
    strength: 'Strength · Power and prehab',
    mobility: 'Mobility · Range',
    focus: {
      full: 'Strength · Power and prehab',
      lower: 'Strength · Lower body',
      upper: 'Strength · Upper body and core',
      hips: 'Mobility · Hips and legs',
      spine: 'Mobility · Back and shoulders',
    } as Record<string, string>,
    hard: (what: string, best: boolean) =>
      best
        ? `Key session: ${what}, in the sport where you keep your sessions best.`
        : `Key session: ${what}, away from the other hard sessions.`,
    longWhy: 'Key session: long volume builds the aerobic engine.',
    moreWork: 'Your last hard sessions felt easy: this one asks a little more.',
    longRace: (blocks: string) =>
      `Key session: ${blocks} at your race effort, on legs already worked.`,
    easy: 'Easy volume to absorb the key sessions.',
    easyAlone: 'Easy volume: endurance is built at a comfortable pace.',
    recovery: 'Active recovery the day after a hard session.',
    strengthWhy: 'Strength to protect the tendons, off the hard days.',
    mobilityWhy: 'Held range work, what the day’s limits allow.',
    reminder: 'Race-effort reminder',
    eve: 'Activation',
    reminderWhy: (blocks: string) =>
      `${blocks} at your race effort, the rest easy: a reminder, not training.`,
    reminderEasyWhy: 'Short and easy: keep the feel before your race.',
    eveWhy: 'A few minutes to wake the legs up. Stop while you still want more.',
    phase: {
      BASE: 'Base',
      BUILD: 'Build',
      PEAK: 'Peak',
      TAPER: 'Taper',
      RACE: 'Race',
    } as Record<PlanPhase, string>,
    week: 'Week',
    summary: (head: string, sessions: number, keys: number, load: number, light: boolean) =>
      `${head}: ${sessions} session${sessions > 1 ? 's' : ''}, ${keys} key, about ${load} load${light ? ', a lighter week' : ''}.`,
  },
} as const;

export function sessionTitle(input: {
  locale: AthleteLocale;
  type: ActivityType;
  role: SessionRole;
  intensity: SessionIntensity;
  repeats: string | null;
  /** Which strength or mobility session of the rotation this is. */
  focus?: string;
}): string {
  const text = TEXT[input.locale];
  if (input.role === 'strength') {
    return text.focus[input.focus ?? 'full'] ?? text.strength;
  }
  if (input.role === 'mobility') {
    return text.focus[input.focus ?? 'hips'] ?? text.mobility;
  }
  const sport = SPORT[input.locale][input.type];
  if (input.role === 'long') {
    return `${sport} · ${input.type === 'SWIM' ? text.longSwim : text.long}`;
  }
  const effort = intensityLabelsIn[input.locale][input.intensity];
  return `${sport} · ${effort}${input.repeats ? ` ${input.repeats}` : ''}`;
}

export function sessionRationale(input: {
  locale: AthleteLocale;
  role: SessionRole;
  intensity: SessionIntensity;
  bestAdherence: boolean;
}): string {
  const text = TEXT[input.locale];
  switch (input.role) {
    case 'hard':
      return text.hard(
        intensityLabelsIn[input.locale][input.intensity].toLowerCase(),
        input.bestAdherence,
      );
    case 'long':
      return text.longWhy;
    case 'recovery':
      return text.recovery;
    case 'strength':
      return text.strengthWhy;
    case 'mobility':
      return text.mobilityWhy;
    default:
      return text.easy;
  }
}

export function weekSummary(input: {
  locale: AthleteLocale;
  phase: PlanPhase | null;
  sessions: number;
  keys: number;
  load: number;
  light: boolean;
}): string {
  const text = TEXT[input.locale];
  const head = input.phase ? text.phase[input.phase] : text.week;
  return text.summary(head, input.sessions, input.keys, input.load, input.light);
}

/** The words of the two sessions that are not a role of their own: a brick's run, a double. */
export function extraCopy(locale: AthleteLocale): {
  brickRun: string;
  brickWhy: string;
  doubleWhy: string;
  hike: string;
  hikeWhy: string;
} {
  const { brickRun, brickWhy, doubleWhy, hike, hikeWhy } = TEXT[locale];
  return { brickRun, brickWhy, doubleWhy, hike, hikeWhy };
}

/** An easy session's reason in a week with no key session: there is nothing to absorb. */
export function easyAloneCopy(locale: AthleteLocale): { easy: string; easyAlone: string } {
  const { easy, easyAlone } = TEXT[locale];
  return { easy, easyAlone };
}

/** An easy run's pace, read from the athlete's own runs (ADR-217): the talk test decides. */
export function usualPaceCopy(locale: AthleteLocale, pace: string): string {
  return locale === 'fr'
    ? `À ton allure habituelle, vers ${pace}/km : tu dois pouvoir parler.`
    : `At your usual pace, around ${pace}/km: you should be able to talk.`;
}

/** A run-walk's title (ADR-218): the bouts, so the session reads before it is opened. */
export function runWalkTitle(
  locale: AthleteLocale,
  prescription: { blocks: { times?: number; steps: { minutes: number }[] }[] },
): string {
  const bouts =
    prescription.blocks.find((block) => (block.times ?? 1) > 1) ?? prescription.blocks[1];
  const label = `${bouts?.times ?? 1} × ${bouts?.steps[0]?.minutes ?? 1}′`;
  return locale === 'fr' ? `Course · Marche-course ${label}` : `Run · Run-walk ${label}`;
}

/** A swim by bouts, titled by them (ADR-251). */
export function swimBoutsTitle(
  locale: AthleteLocale,
  prescription: { blocks: { times?: number; steps: { minutes: number }[] }[] },
): string {
  const bouts = prescription.blocks.find((block) => (block.times ?? 1) > 1);
  const label = `${bouts?.times ?? 1} × ${bouts?.steps[0]?.minutes ?? 1}′`;
  return locale === 'fr' ? `Natation · Petites longueurs ${label}` : `Swim · Short bouts ${label}`;
}

const SPRINT_TEXT = {
  fr: {
    title: (count: number, seconds: number) => `Course · Sprints en côte ${count} × ${seconds} s`,
    why: 'Séance clé : quelques secondes très vite, bien récupérées. Léger pour le cœur, dur pour les muscles.',
    jog: 'Trot très facile, un peu plus vif sur la fin',
    drills:
      'Gammes, 2 × 20 m de chaque, retour en marchant : griffés, pas sautés, montées de genoux, talons-fesses',
    buildUp: 'Accélération progressive : 70 %, puis 80 %, puis 90 %',
    walk: 'Marche',
    sprint:
      'En côte douce et sèche, vite et grand, sans forcer. Arrête la série dès qu’un muscle tire ou que tu vas nettement moins loin',
    walkDown: 'Redescends en marchant. Pas prêt ? Mets la montre en pause',
    home: 'Trot très facile ou marche',
    stride: 'Vite et relâché, sur du plat, jamais à fond',
  },
  en: {
    title: (count: number, seconds: number) => `Run · Hill sprints ${count} × ${seconds} s`,
    why: 'Key session: a few seconds very fast, fully recovered. Light for the heart, hard for the muscles.',
    jog: 'Very easy jog, a little brisker at the end',
    drills: 'Drills, 2 × 20 m each, walk back: ankling, skips, high knees, butt kicks',
    buildUp: 'Build up: 70%, then 80%, then 90%',
    walk: 'Walk',
    sprint:
      'On a gentle, dry hill, fast and tall, not straining. End the set if a muscle pulls or you cover clearly less ground',
    walkDown: 'Walk back down. Not ready? Pause the watch',
    home: 'Very easy jog or walk',
    stride: 'Fast and relaxed, on flat ground, never all-out',
  },
} as const;

/** The words of a hill sprint session: what to do, and when to stop (ADR-234). */
export function sprintCopy(locale: AthleteLocale) {
  return SPRINT_TEXT[locale];
}

/** The words of the strides that end an easy run. */
export function strideCopy(locale: AthleteLocale) {
  const { stride, walk } = SPRINT_TEXT[locale];
  return { stride, walk };
}

/** Why a long outing holds blocks at the race's effort. */
export function longRaceRationale(locale: AthleteLocale, blocks: string): string {
  return TEXT[locale].longRace(blocks);
}

/** Why a hard session holds more work than the last ones. */
export function moreWorkRationale(locale: AthleteLocale): string {
  return TEXT[locale].moreWork;
}

/** Why the week keeps to what it does while a zone hurts (ADR-242). */
export function sparedAdvice(locale: AthleteLocale, zone: string): string {
  return locale === 'en'
    ? `Easy, and nothing that loads what hurts (${zone}). Stop if the pain rises.`
    : `En douceur, et sans charger ce qui fait mal (${zone}). Arrête si la douleur monte.`;
}

/** The words of a session of race week (ADR-250). */
export function raceWeekCopy(
  locale: AthleteLocale,
  { type, blocks, isEve }: { type: ActivityType; blocks: string | null; isEve: boolean },
): { title: string; rationale: string } {
  const text = TEXT[locale];
  const sport = SPORT[locale][type];
  if (isEve) {
    return { title: `${sport} · ${text.eve}`, rationale: text.eveWhy };
  }
  return blocks
    ? { title: `${sport} · ${text.reminder} ${blocks}`, rationale: text.reminderWhy(blocks) }
    : {
        title: `${sport} · ${intensityLabelsIn[locale].ENDURANCE}`,
        rationale: text.reminderEasyWhy,
      };
}
