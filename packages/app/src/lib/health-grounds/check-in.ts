import type { AthleteLocale } from '@sharpit/shared/locale';
import {
  healthGroundStage,
  type DeclaredHealthGround,
  type HealthGroundKey,
  type HealthLimits,
} from './catalog';

/**
 * What is asked of a declared condition after a session, and what the answer changes (ADR-243).
 * Three answers each: nothing, a little, a sign to act on. Nothing here is a diagnosis: the last
 * one lightens or stops the plan and sends to a professional. Pure: no I/O.
 */

type Words = Record<AthleteLocale, string>;

/** 0 nothing, 1 a little, 2 a sign to act on. */
export type HealthAnswerLevel = 0 | 1 | 2;

type Check = {
  question: Words;
  answers: readonly { id: string; level: HealthAnswerLevel; label: Words; detail?: Words }[];
  /** What the athlete is told when the answer is the sign to act on. */
  advice: Words;
  /** What the plan holds from then on; `stop` holds everything. */
  effect: HealthLimits | 'stop';
  /** The only stage that lets go of a stop: a doctor's word. Absent: any answer given again does. */
  liftedBy?: string;
};

const NOTHING = { id: 'nothing', level: 0, label: { fr: 'Rien senti', en: 'Nothing' } } as const;

/** The cycle is left out: its symptoms are noted day by day in the journal. */
const CHECKS: Partial<Record<HealthGroundKey, Check>> = {
  asthma: {
    question: { fr: 'Ton souffle ?', en: 'Your breathing?' },
    answers: [
      { id: 'normal', level: 0, label: { fr: 'Normal', en: 'Normal' } },
      { id: 'short', level: 1, label: { fr: 'Un peu court', en: 'A little short' } },
      {
        id: 'wheezing',
        level: 2,
        label: { fr: 'Sifflant', en: 'Wheezing' },
        detail: { fr: 'Ou toux, poitrine serrée', en: 'Or a cough, a tight chest' },
      },
    ],
    advice: {
      fr: 'Garde ton traitement sur toi et parles-en à ton médecin. D’ici là, le plan reste facile. Si tu as du mal à respirer au repos, appelle les secours.',
      en: 'Keep your treatment with you and tell your doctor. Until then the plan stays easy. If you struggle to breathe at rest, call emergency services.',
    },
    effect: { longWarmup: true },
  },
  diabetes: {
    question: { fr: 'Ta glycémie ?', en: 'Your glucose?' },
    answers: [
      { id: 'steady', level: 0, label: { fr: 'Stable', en: 'Steady' } },
      { id: 'low', level: 1, label: { fr: 'Un peu basse', en: 'A little low' } },
      { id: 'hypo', level: 2, label: { fr: 'Une hypo', en: 'A hypo' } },
    ],
    advice: {
      fr: 'Parles-en à ton médecin avant une séance longue ou dure. D’ici là, le plan reste court et facile.',
      en: 'Tell your doctor before a long or hard session. Until then the plan stays short and easy.',
    },
    effect: { shortSessions: true },
  },
  cardiovascular: {
    question: { fr: 'Ton cœur ?', en: 'Your heart?' },
    answers: [
      NOTHING,
      {
        id: 'racing',
        level: 1,
        label: { fr: 'Plus haut que d’habitude', en: 'Higher than usual' },
      },
      {
        id: 'warning',
        level: 2,
        label: { fr: 'Un signe d’alerte', en: 'A warning sign' },
        detail: {
          fr: 'Gêne dans la poitrine, malaise, battements irréguliers',
          en: 'Chest discomfort, faintness, irregular beats',
        },
      },
    ],
    advice: {
      fr: 'Arrête le sport et vois un médecin sans attendre. Si la gêne est là en ce moment, appelle le 15 ou le 112.',
      en: 'Stop training and see a doctor without delay. If you feel it right now, call emergency services.',
    },
    effect: 'stop',
    liftedBy: 'cleared',
  },
  osteoporosis: {
    question: { fr: 'Ton dos, tes os ?', en: 'Your back, your bones?' },
    answers: [
      NOTHING,
      { id: 'sore', level: 1, label: { fr: 'Une gêne', en: 'Some discomfort' } },
      { id: 'sharp', level: 2, label: { fr: 'Une douleur vive', en: 'A sharp pain' } },
    ],
    advice: {
      fr: 'Une douleur vive demande un avis médical. D’ici là, le plan enlève la course, les sauts et les charges.',
      en: 'A sharp pain needs medical advice. Until then the plan takes out running, jumps and loads.',
    },
    effect: { noRun: true, noJumps: true, noLoadedHinge: true },
  },
  pregnancy: {
    question: { fr: 'Comment tu te sens ?', en: 'How do you feel?' },
    answers: [
      { id: 'well', level: 0, label: { fr: 'Bien', en: 'Well' } },
      { id: 'tired', level: 1, label: { fr: 'Fatiguée', en: 'Tired' } },
      {
        id: 'warning',
        level: 2,
        label: { fr: 'Un signe d’alerte', en: 'A warning sign' },
        detail: {
          fr: 'Saignement, contractions, perte de liquide, malaise',
          en: 'Bleeding, contractions, leaking fluid, faintness',
        },
      },
    ],
    advice: {
      fr: 'Arrête le sport et appelle ta maternité ou ta sage-femme maintenant.',
      en: 'Stop training and call your maternity unit or midwife now.',
    },
    effect: 'stop',
  },
  postpartum: {
    question: { fr: 'Ton périnée ?', en: 'Your pelvic floor?' },
    answers: [
      NOTHING,
      { id: 'heavy', level: 1, label: { fr: 'Un peu lourd', en: 'A little heavy' } },
      { id: 'leak', level: 2, label: { fr: 'Fuite ou douleur', en: 'Leaking or pain' } },
    ],
    advice: {
      fr: 'Vois ta sage-femme ou un kiné du périnée. D’ici là, le plan enlève la course et les sauts.',
      en: 'See your midwife or a pelvic physio. Until then the plan takes out running and jumps.',
    },
    effect: { noRun: true, noJumps: true },
  },
  osteoarthritis: {
    question: { fr: 'Tes articulations ?', en: 'Your joints?' },
    answers: [
      { id: 'usual', level: 0, label: { fr: 'Comme d’habitude', en: 'As usual' } },
      { id: 'stiff', level: 1, label: { fr: 'Plus raides', en: 'Stiffer' } },
      { id: 'painful', level: 2, label: { fr: 'Plus douloureuses', en: 'More painful' } },
    ],
    advice: {
      fr: 'Si ça dure plus d’un jour, parles-en à ton médecin. D’ici là, vélo et natation passent avant la course.',
      en: 'If it lasts more than a day, tell your doctor. Until then riding and swimming come before running.',
    },
    effect: { lowImpact: true, noJumps: true },
  },
  other: {
    question: { fr: 'Et ta santé ?', en: 'And your health?' },
    answers: [
      NOTHING,
      { id: 'some', level: 1, label: { fr: 'Une gêne', en: 'Some discomfort' } },
      { id: 'stopped', level: 2, label: { fr: 'Ça m’a arrêté', en: 'It made me stop' } },
    ],
    advice: {
      fr: 'Parles-en à un professionnel de santé. D’ici là, le plan reste facile.',
      en: 'Tell a health professional. Until then the plan stays easy.',
    },
    effect: {},
  },
};

const checkOf = (key: string): Check | undefined => CHECKS[key as HealthGroundKey];

/** A condition as stored, `createdAt` being when the athlete last answered for it. */
export type StoredHealthGround = DeclaredHealthGround & { createdAt: Date };

export type StoredHealthCheckin = {
  groundKey: string;
  activityId: string;
  answer: string;
  updatedAt: Date;
};

export function healthAnswerLevel(key: string, answer: string): HealthAnswerLevel | null {
  return checkOf(key)?.answers.find((entry) => entry.id === answer)?.level ?? null;
}

const levelOf = (checkin: StoredHealthCheckin) =>
  healthAnswerLevel(checkin.groundKey, checkin.answer) ?? 0;

/** What was said of this condition since the athlete last answered for it, the latest first. */
function saidOf(ground: StoredHealthGround, checkins: readonly StoredHealthCheckin[]) {
  const liftedBy = checkOf(ground.key)?.liftedBy;
  const isRenewed = !liftedBy || liftedBy === ground.stage;
  return checkins
    .filter(
      (entry) =>
        entry.groundKey === ground.key && (!isRenewed || entry.updatedAt >= ground.createdAt),
    )
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
}

/** After this many quiet answers, only a demanding session is asked about. */
const QUIET_STREAK = 3;

export type HealthCheckIn = {
  key: string;
  question: string;
  answers: { id: string; label: string; detail: string | null }[];
  /** The answer given for this session. */
  answered: string | null;
  /** What to do about it, when it calls for something. */
  advice: string | null;
};

/**
 * The one condition asked about after this session: the one that spoke loudest last, else the
 * first declared. Quiet three times running, it is left alone until a demanding session.
 */
export function chooseHealthCheckIn(input: {
  grounds: readonly StoredHealthGround[];
  checkins: readonly StoredHealthCheckin[];
  activityId: string;
  isDemanding: boolean;
  locale: AthleteLocale;
}): HealthCheckIn | null {
  const { grounds, checkins, activityId, isDemanding, locale } = input;
  const candidates = grounds
    .filter((ground) => checkOf(ground.key) && healthGroundStage(ground.key, ground.stage))
    .map((ground) => {
      const said = saidOf(ground, checkins);
      const here = said.find((entry) => entry.activityId === activityId) ?? null;
      const before = said.filter((entry) => entry.activityId !== activityId);
      return { ground, here, before, last: before[0] ? levelOf(before[0]) : 0 };
    });
  const answered = candidates.find((candidate) => candidate.here);
  const owed = candidates
    .filter(
      ({ before }) =>
        isDemanding ||
        before.length < QUIET_STREAK ||
        before.slice(0, QUIET_STREAK).some((entry) => levelOf(entry) > 0),
    )
    .sort((a, b) => b.last - a.last);
  const chosen = answered ?? owed[0];
  const check = chosen ? checkOf(chosen.ground.key) : undefined;
  if (!chosen || !check) {
    return null;
  }
  const { here } = chosen;
  return {
    key: chosen.ground.key,
    question: check.question[locale],
    answers: check.answers.map(({ id, label, ...rest }) => ({
      id,
      label: label[locale],
      detail: 'detail' in rest && rest.detail ? rest.detail[locale] : null,
    })),
    answered: here?.answer ?? null,
    advice: here && levelOf(here) === 2 ? check.advice[locale] : null,
  };
}

/** A sign to act on holds the plan this long; a stop holds until the condition is saved again. */
const HELD_DAYS = 14;

export type HealthHold = {
  /** No session at all until the athlete says a doctor has seen it. */
  stopped: boolean;
  /** Nothing above endurance. */
  easyOnly: boolean;
  limits: HealthLimits;
};

/** What the latest answers hold in the plan: a better one lets go of it. */
export function healthHoldOf(
  grounds: readonly StoredHealthGround[],
  checkins: readonly StoredHealthCheckin[],
  now: Date,
): HealthHold {
  const hold: HealthHold = { stopped: false, easyOnly: false, limits: {} };
  for (const ground of grounds) {
    const [last] = saidOf(ground, checkins);
    const effect = checkOf(ground.key)?.effect;
    if (!last || !effect || levelOf(last) < 2) {
      continue;
    }
    if (effect === 'stop') {
      hold.stopped = true;
    } else if (now.getTime() - last.updatedAt.getTime() < HELD_DAYS * 864e5) {
      hold.easyOnly = true;
      Object.assign(hold.limits, effect);
    }
  }
  return hold;
}

/** What « Ajuster le planning » opens with, in the athlete's voice; null when nothing calls for it. */
export function healthAdaptFocus(input: {
  key: string;
  answer: string;
  /** « ma course seuil » */
  sessionName: string;
  nextDemanding: boolean;
  locale: AthleteLocale;
}): string | null {
  const { key, answer, sessionName, nextDemanding, locale } = input;
  const check = checkOf(key);
  const said = check?.answers.find((entry) => entry.id === answer);
  if (!check || !said || said.level === 0 || (said.level === 1 && !nextDemanding)) {
    return null;
  }
  const words = `${check.question[locale]} ${said.label[locale]}.`;
  return locale === 'fr'
    ? `Après ${sessionName} : ${words} Allège la suite de ma semaine, sans intensité.`
    : `After ${sessionName}: ${words} Lighten the rest of my week, with no intensity.`;
}
