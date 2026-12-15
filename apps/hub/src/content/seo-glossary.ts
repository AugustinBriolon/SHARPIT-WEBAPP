export type GlossaryTerm = {
  slug: string;
  /** Last real edit of this copy, as YYYY-MM-DD: the sitemap and the page show it. Bump it with the copy. */
  updatedAt: string;
  term: string;
  /** The definition in one sentence: the page's first line and the answer engines' quote. */
  definition: string;
  body: string[];
  related: { label: string; href: string }[];
};

const DATE = '2026-12-09';

// Definitions follow the usual coaching usage; numbers are the classic ones and say so.
export const GLOSSARY: Record<string, GlossaryTerm> = {
  vma: {
    slug: 'vma',
    updatedAt: DATE,
    term: 'VMA',
    definition:
      'La VMA (vitesse maximale aérobie) est la vitesse de course à laquelle tu atteins ta consommation maximale d’oxygène.',
    body: [
      'Elle se tient de 4 à 8 minutes environ. Le test de 6 minutes l’estime : la distance en mètres divisée par 100 donne la VMA en km/h.',
      'Elle sert surtout à régler tes allures : l’endurance fondamentale se court entre 60 et 70 % de VMA, le seuil vers 85 à 90 %.',
    ],
    related: [
      { label: 'Calcul VMA et allures', href: '/outils/calcul-vma-allures' },
      { label: 'Coach running en ligne', href: '/coach-running' },
    ],
  },
  'endurance-fondamentale': {
    slug: 'endurance-fondamentale',
    updatedAt: DATE,
    term: 'Endurance fondamentale',
    definition:
      'L’endurance fondamentale est une allure facile, où tu peux parler en courant, qui fait l’essentiel du volume d’une préparation.',
    body: [
      'Elle correspond à peu près à 60 à 70 % de ta VMA, ou à la zone 2 de fréquence cardiaque.',
      'Courir trop vite les footings faciles est l’erreur la plus fréquente : la fatigue monte sans que l’endurance progresse davantage.',
    ],
    related: [
      { label: 'Zone 2', href: '/lexique/zone-2' },
      { label: 'Calcul des zones cardiaques', href: '/outils/zones-cardiaques' },
    ],
  },
  'zone-2': {
    slug: 'zone-2',
    updatedAt: DATE,
    term: 'Zone 2',
    definition:
      'La zone 2 est la deuxième des cinq zones de fréquence cardiaque, celle de l’endurance facile, entre 60 et 70 % de ta réserve cardiaque avec la méthode de Karvonen.',
    body: [
      'Les bornes changent selon la méthode : pourcentage de FC max, de réserve cardiaque ou de FC au seuil. Garde une seule méthode.',
      'La plupart des plans d’endurance y placent la majorité des heures d’entraînement.',
    ],
    related: [
      { label: 'Calcul des zones cardiaques', href: '/outils/zones-cardiaques' },
      { label: 'Endurance fondamentale', href: '/lexique/endurance-fondamentale' },
    ],
  },
  seuil: {
    slug: 'seuil',
    updatedAt: DATE,
    term: 'Seuil',
    definition:
      'Le seuil est l’intensité au-delà de laquelle la fatigue s’accumule vite : l’effort le plus dur que tu peux tenir environ une heure.',
    body: [
      'En course, il se situe vers 85 à 90 % de la VMA ; à vélo, il correspond à peu près à la FTP ; en natation, à la CSS.',
      'Les séances au seuil (par exemple 3 × 10 minutes) sont des séances clés : elles demandent de la récupération autour.',
    ],
    related: [
      { label: 'FTP', href: '/lexique/ftp' },
      { label: 'CSS', href: '/lexique/css' },
    ],
  },
  ftp: {
    slug: 'ftp',
    updatedAt: DATE,
    term: 'FTP',
    definition:
      'La FTP (functional threshold power) est la puissance la plus élevée, en watts, que tu peux tenir à vélo environ une heure.',
    body: [
      'Elle s’estime souvent avec un test de 20 minutes à fond : la FTP est un peu inférieure à la puissance moyenne tenue sur ce test.',
      'Tes zones de puissance et la charge des séances de vélo se calculent à partir d’elle : refais le test quand ta forme change.',
    ],
    related: [
      { label: 'Coach vélo en ligne', href: '/coach-velo' },
      { label: 'Seuil', href: '/lexique/seuil' },
    ],
  },
  css: {
    slug: 'css',
    updatedAt: DATE,
    term: 'CSS',
    definition:
      'La CSS (critical swim speed) est ton allure seuil en natation, exprimée en temps aux 100 mètres.',
    body: [
      'Elle se calcule avec un 400 m et un 200 m nagés à fond : CSS = (temps du 400 m − temps du 200 m) ÷ 2, en secondes aux 100 m.',
      'Elle règle tes séries : un peu plus lent que la CSS pour l’endurance, à la CSS pour le travail au seuil.',
    ],
    related: [
      { label: 'Coach triathlon en ligne', href: '/coach-triathlon' },
      { label: 'Seuil', href: '/lexique/seuil' },
    ],
  },
  tss: {
    slug: 'tss',
    updatedAt: DATE,
    term: 'TSS',
    definition:
      'Le TSS (training stress score) chiffre la charge d’une séance en combinant sa durée et son intensité : une heure au seuil vaut 100.',
    body: [
      'Une sortie facile d’une heure vaut bien moins de 100, une séance plus longue ou plus dure davantage.',
      'Additionnés jour après jour, ces scores donnent la charge chronique (CTL) et la fatigue récente (ATL).',
    ],
    related: [
      { label: 'CTL, ATL et TSB', href: '/lexique/ctl-atl-tsb' },
      { label: 'Charge d’entraînement et forme', href: '/aide/scores/charge-et-forme' },
    ],
  },
  'ctl-atl-tsb': {
    slug: 'ctl-atl-tsb',
    updatedAt: DATE,
    term: 'CTL, ATL et TSB',
    definition:
      'CTL, ATL et TSB décrivent ta charge : la CTL est ta charge chronique (environ 6 semaines), l’ATL ta fatigue récente (environ 7 jours) et la TSB leur différence, ta fraîcheur.',
    body: [
      'Chacune est une moyenne pondérée de ta charge quotidienne, avec des constantes de temps de 42 jours pour la CTL et de 7 jours pour l’ATL.',
      'Une TSB très négative signale une fatigue accumulée ; une TSB qui remonte avant la course est le signe d’un affûtage.',
    ],
    related: [
      { label: 'TSS', href: '/lexique/tss' },
      { label: 'Affûtage', href: '/lexique/affutage' },
    ],
  },
  vfc: {
    slug: 'vfc',
    updatedAt: '2026-12-15',
    term: 'VFC',
    definition:
      'La VFC (variabilité de la fréquence cardiaque) mesure les variations de temps entre deux battements du cœur ; elle reflète l’état de récupération de ton système nerveux.',
    body: [
      'Elle se lit le matin ou la nuit, en millisecondes. Sa valeur seule dit peu : ce qui compte, c’est l’écart à ta propre normale.',
      'Repères : chez l’adulte en bonne santé, une mesure courte au repos donne en moyenne 42 ms de RMSSD, avec des moyennes de 19 à 75 ms selon les études (revue de Nunan, 2010), et la VFC baisse d’environ moitié entre 20 et 60 ans. 22, 26 ou 50 ms peuvent donc toutes être normales.',
      'Apple Santé affiche le SDNN, Garmin, Oura ou Whoop la RMSSD : deux mesures différentes, aux chiffres non comparables. Compare-toi toujours avec la même montre.',
      'SharpIt la compare à tes quatorze derniers jours : un écart de moins de 5 % est du bruit, au-delà il est lu dans la décision du jour.',
    ],
    related: [
      { label: 'VFC basse ce matin : je cours ou pas ?', href: '/guides/vfc-basse-le-matin-courir-ou-pas' },
      { label: 'Ta ligne de base personnelle', href: '/aide/methode/ligne-de-base' },
      { label: 'La récupération', href: '/aide/scores/recuperation' },
    ],
  },
  affutage: {
    slug: 'affutage',
    updatedAt: DATE,
    term: 'Affûtage',
    definition:
      'L’affûtage est la baisse du volume d’entraînement dans les une à trois semaines avant une course, en gardant un peu d’intensité, pour arriver frais.',
    body: [
      'Le volume baisse nettement, la fréquence des séances et quelques efforts courts à allure de course restent.',
      'Trop court, la fatigue reste ; trop long ou trop léger, la forme commence à s’éroder.',
    ],
    related: [
      { label: 'CTL, ATL et TSB', href: '/lexique/ctl-atl-tsb' },
      { label: 'Coach triathlon en ligne', href: '/coach-triathlon' },
    ],
  },
  enchainement: {
    slug: 'enchainement',
    updatedAt: DATE,
    term: 'Enchaînement (brick)',
    definition:
      'Un enchaînement, ou brick, est une séance de triathlon qui enchaîne deux sports sans pause, le plus souvent du vélo puis de la course.',
    body: [
      'Il habitue les jambes à courir après le vélo et fait travailler la transition.',
      'Dans SharpIt, un enchaînement est planifié, affiché et relu comme une seule séance, transition comprise.',
    ],
    related: [
      { label: 'Les enchaînements dans SharpIt', href: '/aide/plan/enchainements' },
      { label: 'Coach triathlon en ligne', href: '/coach-triathlon' },
    ],
  },
};

export function findTerm(slug: string): GlossaryTerm | undefined {
  return GLOSSARY[slug];
}
