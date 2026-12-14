import { PRO_DAILY_BUDGET_USD, questionsFor } from './ai-budget-shared';

/**
 * SharpIt Pro perks — the one list, shared by the web Pro page and `/api/v1/pro` (the
 * native app never duplicates the copy). Icons are a web concern, added in
 * `components/settings/pro/pro-perks.ts`.
 */
export type ProPerkData = {
  /** Stable key — the native app addresses perks by it. Never reuse one. */
  id: string;
  title: string;
  description: string;
  /**
   * `pro`: actually gated by hasProAccess() today.
   * `included`: real, shipped, free for every athlete today — not a Pro perk yet.
   * `planned`: not built — no href, nothing to link to.
   */
  status: 'pro' | 'included' | 'planned';
  href?: string;
};

/**
 * Réservé au palier Pro aujourd'hui — vérifié dans le code avant chaque ajout ici. Le coaching
 * entier est Pro (ADR-097) : tes données, elles, restent ouvertes à tous.
 */
export const PRO_ONLY_PERKS: ProPerkData[] = [
  {
    id: 'coach',
    title: 'Coach à la demande',
    description: `Pose tes questions au coach qui connaît tes données : environ ${questionsFor(PRO_DAILY_BUDGET_USD)} par 24 h.`,
    status: 'pro',
  },
  {
    id: 'adaptive-plan',
    title: 'Plan qui s’adapte',
    description:
      'Le coach écrit chaque semaine et la réajuste après une séance sautée ou une nuit courte. Sans Pro, une semaine offerte tous les 30 jours.',
    status: 'pro',
  },
  {
    id: 'weekly-review',
    title: 'Bilan hebdomadaire',
    description:
      'Le coach fait le point sur ton volume, ta charge et ta récup, puis prépare la semaine suivante.',
    status: 'pro',
    href: '/plan/bilan',
  },
  {
    id: 'session-analysis',
    title: 'Analyse de séance',
    description:
      'Chaque séance lue par le coach : ce qui a marché, ce qui a coûté, ce que ça change pour la suite.',
    status: 'pro',
    href: '/activite',
  },
  {
    id: 'journal-coach-read',
    title: 'Habitudes qui paient',
    description:
      'Le coach croise ton journal avec ta progression et te propose 1 à 2 changements à tester sur 7 jours.',
    status: 'pro',
    href: '/journal/analyses',
  },
  {
    id: 'nutrition-reading',
    title: 'Lecture coach · nutrition',
    description:
      'Chaque jour, le coach lit ce que tu as mangé face à ton entraînement : carburant, qualité, régime, avec une action concrète. Ton journal alimentaire reste ouvert à tous.',
    status: 'pro',
  },
  {
    id: 'biological-age',
    title: 'Âge biologique',
    description:
      'Ton âge forme, calculé par SharpIt à partir de ta VO₂max. Une estimation d’entraînement, pas un diagnostic.',
    status: 'pro',
  },
  {
    id: 'watch-push',
    title: 'Envoi vers la montre',
    description: 'Tes séances planifiées envoyées sur ta montre Garmin (course, vélo, natation).',
    status: 'pro',
    href: '/plan/semaine',
  },
  {
    id: 'extra-widgets',
    title: 'Widgets supplémentaires',
    description:
      'Sommeil, poids, volume de la semaine, régularité et prochain objectif sur ton écran d’accueil. Séance du jour, verdict et nutrition restent gratuits.',
    status: 'pro',
  },
  {
    id: 'support',
    title: 'Soutenir SharpIt',
    description:
      'SharpIt est construit par un athlète, sans publicité ni revente de données. Ton abonnement le fait vivre.',
    status: 'pro',
  },
];

/** Déjà là, gratuit, pour tout le monde — pas encore une raison de payer. */
export const INCLUDED_FOR_EVERYONE: ProPerkData[] = [];

/** Sur la feuille de route, rien à montrer encore. */
export const PLANNED_PERKS: ProPerkData[] = [];

/** Every perk, in display order: Pro, then included, then planned. */
export const ALL_PRO_PERKS: ProPerkData[] = [
  ...PRO_ONLY_PERKS,
  ...INCLUDED_FOR_EVERYONE,
  ...PLANNED_PERKS,
];
