export type PlanWeek = { focus: string; sessions: string[] };

export type TrainingPlan = {
  slug: string;
  /** Last real edit of this copy, as YYYY-MM-DD: the sitemap and the page show it. Bump it with the copy. */
  updatedAt: string;
  sport: 'Course à pied' | 'Triathlon';
  metaTitle: string;
  metaDescription: string;
  h1: string;
  tagline: string;
  directAnswer: string;
  /** What the plan asks before starting, and the intensities it uses. */
  prerequisites: string[];
  intensities: { name: string; how: string }[];
  weeks: PlanWeek[];
  faq: { question: string; answer: string }[];
  related: { label: string; href: string }[];
};

const DATE = '2026-12-09';

const RUN_INTENSITIES = [
  { name: 'EF', how: 'endurance fondamentale, 60 à 70 % de VMA, tu peux parler' },
  { name: 'AS', how: 'allure semi-marathon, environ 80 à 85 % de VMA' },
  { name: 'A10', how: 'allure 10 km, environ 85 à 90 % de VMA' },
  { name: 'Seuil', how: 'effort tenable une heure, 85 à 90 % de VMA' },
  { name: 'VMA', how: 'fractionné court, 95 à 105 % de VMA' },
];

// Classic progressions: a lighter week every fourth, a taper before the race, two to three
// hard sessions a week at most (the same limits SharpIt's Gate applies).
export const PLANS: Record<string, TrainingPlan> = {
  'semi-marathon-2h-12-semaines': {
    slug: 'semi-marathon-2h-12-semaines',
    updatedAt: DATE,
    sport: 'Course à pied',
    metaTitle: 'Plan semi-marathon en 2 h : 12 semaines, 3 séances par semaine',
    metaDescription:
      'Un plan d’entraînement gratuit pour courir un semi-marathon en 2 heures : 12 semaines, 3 séances par semaine, détaillé semaine par semaine.',
    h1: 'Plan semi-marathon en 2 heures : 12 semaines, 3 séances par semaine',
    tagline:
      'Pour finir ton semi autour de 5:40 /km, avec une semaine plus légère toutes les quatre.',
    directAnswer:
      'Pour courir un semi-marathon en 2 heures, il faut tenir 5:41 /km pendant 21,1 km. Ce plan de 12 semaines compte 3 séances par semaine : un footing en endurance fondamentale, une séance de qualité (seuil ou VMA) et une sortie longue qui monte de 60 à 95 minutes avec des blocs à allure semi. Les semaines 4 et 8 sont plus légères, et les deux dernières servent d’affûtage. Il convient si tu cours déjà 30 à 40 minutes trois fois par semaine.',
    prerequisites: [
      'Courir 30 à 40 minutes sans t’arrêter, trois fois par semaine.',
      'Une VMA d’environ 13 à 14 km/h : vérifie tes allures avec le calculateur.',
      'Aucune douleur qui dure : en cas de doute, demande un avis médical avant de commencer.',
    ],
    intensities: RUN_INTENSITIES,
    weeks: [
      {
        focus: 'Reprise',
        sessions: [
          '40 min EF',
          '40 min EF dont 8 × 30 s VMA / 30 s trot',
          'Sortie longue 60 min EF',
        ],
      },
      {
        focus: 'Base',
        sessions: [
          '45 min EF',
          '50 min dont 2 × 8 min seuil, récup 2 min',
          'Sortie longue 65 min EF',
        ],
      },
      {
        focus: 'Base',
        sessions: [
          '45 min EF',
          '50 min dont 10 × 1 min VMA / 1 min trot',
          'Sortie longue 70 min dont 2 × 10 min AS',
        ],
      },
      {
        focus: 'Semaine légère',
        sessions: ['35 min EF', '40 min EF et 5 lignes droites', 'Sortie longue 50 min EF'],
      },
      {
        focus: 'Développement',
        sessions: [
          '45 min EF',
          '55 min dont 3 × 8 min seuil, récup 2 min',
          'Sortie longue 75 min dont 2 × 12 min AS',
        ],
      },
      {
        focus: 'Développement',
        sessions: [
          '50 min EF',
          '50 min dont 6 × 2 min VMA, récup 1 min 30',
          'Sortie longue 80 min dont 3 × 10 min AS',
        ],
      },
      {
        focus: 'Développement',
        sessions: [
          '45 min EF',
          '60 min dont 2 × 12 min seuil, récup 3 min',
          'Sortie longue 85 min dont 20 min AS',
        ],
      },
      {
        focus: 'Semaine légère',
        sessions: [
          '40 min EF',
          '45 min dont 5 × 3 min seuil, récup 1 min 30',
          'Sortie longue 60 min EF',
        ],
      },
      {
        focus: 'Spécifique',
        sessions: [
          '50 min EF',
          '60 min dont 3 × 10 min seuil, récup 2 min',
          'Sortie longue 90 min dont 2 × 15 min AS',
        ],
      },
      {
        focus: 'Spécifique',
        sessions: [
          '50 min EF',
          '55 min dont 8 × 2 min VMA, récup 1 min 30',
          'Sortie longue 95 min dont 30 min AS',
        ],
      },
      {
        focus: 'Affûtage',
        sessions: [
          '40 min EF',
          '50 min dont 3 × 8 min AS, récup 2 min',
          'Sortie longue 70 min dont 15 min AS',
        ],
      },
      {
        focus: 'Course',
        sessions: [
          '30 min EF et 4 lignes droites',
          '20 min EF dont 2 × 3 min AS',
          'Le semi-marathon',
        ],
      },
    ],
    faq: [
      {
        question: 'Et si je rate une séance ?',
        answer:
          'Ne la double pas le lendemain. Un footing raté ne change rien ; une séance de qualité ou une sortie longue se décale si tu gardes 24 h avant la prochaine séance dure.',
      },
      {
        question: 'Puis-je ajouter une quatrième séance ?',
        answer:
          'Oui, un footing de 30 à 40 minutes en endurance fondamentale, à partir de la semaine 5, si tu récupères bien.',
      },
      {
        question: 'Quelle allure au départ du semi ?',
        answer:
          'Ton allure cible, voire quelques secondes plus lente sur les 3 premiers kilomètres. Partir trop vite coûte plus cher à la fin.',
      },
    ],
    related: [
      { label: 'Calcul VMA et allures', href: '/outils/calcul-vma-allures' },
      { label: 'Endurance fondamentale', href: '/lexique/endurance-fondamentale' },
      { label: 'Coach running en ligne', href: '/coach-running' },
      {
        label: 'Rattraper une séance ratée sans se blesser',
        href: '/guides/rattraper-seance-course-a-pied-sans-se-blesser',
      },
    ],
  },
  '10-km-moins-50-minutes-10-semaines': {
    slug: '10-km-moins-50-minutes-10-semaines',
    updatedAt: DATE,
    sport: 'Course à pied',
    metaTitle: 'Plan 10 km en moins de 50 minutes : 10 semaines, 3 séances',
    metaDescription:
      'Un plan d’entraînement gratuit pour courir un 10 km en moins de 50 minutes : 10 semaines, 3 séances par semaine, semaine par semaine.',
    h1: 'Plan 10 km en moins de 50 minutes : 10 semaines, 3 séances par semaine',
    tagline:
      'Pour tenir 5:00 /km sur 10 km, avec du fractionné et une sortie longue chaque semaine.',
    directAnswer:
      'Pour courir un 10 km en moins de 50 minutes, il faut tenir 5:00 /km. Ce plan de 10 semaines compte 3 séances par semaine : un footing en endurance fondamentale, une séance de VMA ou d’allure 10 km, et une sortie longue de 50 à 70 minutes. La semaine 4 et la semaine 8 sont plus légères, la semaine 9 commence l’affûtage. Il convient avec une VMA d’environ 13,5 à 14 km/h.',
    prerequisites: [
      'Courir 40 minutes sans t’arrêter, trois fois par semaine.',
      'Une VMA d’environ 13,5 à 14 km/h : vérifie tes allures avec le calculateur.',
      'Aucune douleur qui dure : en cas de doute, demande un avis médical avant de commencer.',
    ],
    intensities: RUN_INTENSITIES,
    weeks: [
      {
        focus: 'Reprise',
        sessions: ['40 min EF', '40 min dont 10 × 30 s VMA / 30 s trot', 'Sortie longue 55 min EF'],
      },
      {
        focus: 'Base',
        sessions: [
          '40 min EF',
          '45 min dont 6 × 1 min VMA / 1 min trot',
          'Sortie longue 60 min EF',
        ],
      },
      {
        focus: 'Base',
        sessions: [
          '45 min EF',
          '50 min dont 2 × 10 min seuil, récup 2 min',
          'Sortie longue 65 min EF',
        ],
      },
      {
        focus: 'Semaine légère',
        sessions: ['35 min EF', '40 min EF et 5 lignes droites', 'Sortie longue 50 min EF'],
      },
      {
        focus: 'Développement',
        sessions: [
          '45 min EF',
          '55 min dont 5 × 1 000 m A10, récup 1 min 30',
          'Sortie longue 65 min EF',
        ],
      },
      {
        focus: 'Développement',
        sessions: [
          '45 min EF',
          '50 min dont 8 × 400 m VMA, récup 1 min',
          'Sortie longue 70 min EF',
        ],
      },
      {
        focus: 'Spécifique',
        sessions: [
          '45 min EF',
          '60 min dont 3 × 2 000 m A10, récup 2 min',
          'Sortie longue 70 min EF',
        ],
      },
      {
        focus: 'Semaine légère',
        sessions: [
          '40 min EF',
          '45 min dont 2 × 10 min seuil, récup 2 min',
          'Sortie longue 55 min EF',
        ],
      },
      {
        focus: 'Affûtage',
        sessions: ['40 min EF', '50 min dont 4 × 1 000 m A10, récup 1 min 30', '45 min EF'],
      },
      {
        focus: 'Course',
        sessions: ['30 min EF et 4 lignes droites', '15 min EF dont 3 × 2 min A10', 'Le 10 km'],
      },
    ],
    faq: [
      {
        question: 'Et si je rate une séance ?',
        answer:
          'Ne la double pas le lendemain. Garde la séance de qualité de la semaine si tu peux la placer à 24 h d’une autre séance dure ; sinon, passe à la suite.',
      },
      {
        question: 'Mon 10 km est vallonné, que changer ?',
        answer:
          'Remplace une séance de VMA sur deux par des côtes courtes (8 à 10 × 30 s en montée, retour en trottinant) et cours à l’effort plutôt qu’à l’allure.',
      },
      {
        question: 'Que faire la veille de la course ?',
        answer:
          'Repos ou 15 minutes très faciles. Rien de nouveau : ni chaussures, ni repas inhabituel.',
      },
    ],
    related: [
      { label: 'Calcul VMA et allures', href: '/outils/calcul-vma-allures' },
      { label: 'VMA', href: '/lexique/vma' },
      { label: 'Coach running en ligne', href: '/coach-running' },
    ],
  },
  'triathlon-m-12-semaines': {
    slug: 'triathlon-m-12-semaines',
    updatedAt: DATE,
    sport: 'Triathlon',
    metaTitle: 'Plan triathlon M (olympique) : 12 semaines, 6 à 8 h par semaine',
    metaDescription:
      'Un plan d’entraînement gratuit pour finir un triathlon M (1,5 km, 40 km, 10 km) : 12 semaines, 6 séances par semaine, enchaînements compris.',
    h1: 'Plan triathlon M (olympique) : 12 semaines, 6 à 8 heures par semaine',
    tagline:
      '1,5 km de natation, 40 km de vélo, 10 km de course : six séances par semaine et un enchaînement.',
    directAnswer:
      'Un triathlon M (olympique) enchaîne 1,5 km de natation, 40 km de vélo et 10 km de course. Ce plan de 12 semaines compte 6 séances par semaine, deux par sport, pour 6 à 8 heures : une séance d’endurance et une séance de qualité dans chaque sport, et un enchaînement vélo puis course dès la semaine 3. Les semaines 4 et 8 sont plus légères, les deux dernières servent d’affûtage. Il convient si tu nages 1 000 m en crawl et cours déjà 40 minutes.',
    prerequisites: [
      'Nager 1 000 m en crawl sans t’arrêter, rouler 1 h 30 et courir 40 minutes.',
      'Connaître tes allures : VMA pour la course, CSS pour la natation, FTP ou zones cardiaques pour le vélo.',
      'Aucune douleur qui dure : en cas de doute, demande un avis médical avant de commencer.',
    ],
    intensities: [
      { name: 'Z2', how: 'endurance facile dans chaque sport, tu peux parler' },
      { name: 'EF', how: 'endurance fondamentale en course, la Z2 de la course' },
      { name: 'CSS', how: 'allure seuil en natation, aux 100 m' },
      { name: 'Seuil', how: 'effort tenable une heure : FTP à vélo, 85 à 90 % de VMA en course' },
      { name: 'Tempo', how: 'un peu sous le seuil, effort soutenu mais contrôlé' },
      { name: 'A10', how: 'allure 10 km en course, environ 85 à 90 % de VMA' },
      { name: 'VMA', how: 'fractionné court en course, 95 à 105 % de VMA' },
      { name: 'Brick', how: 'vélo puis course enchaînés, sans pause' },
    ],
    weeks: [
      {
        focus: 'Reprise',
        sessions: [
          'Natation 1 500 m dont 6 × 100 m souples',
          'Natation 1 500 m technique',
          'Vélo 1 h 15 Z2',
          'Vélo 1 h dont 4 × 5 min tempo',
          'Course 40 min EF',
          'Course 35 min dont 6 × 1 min VMA',
        ],
      },
      {
        focus: 'Base',
        sessions: [
          'Natation 1 800 m dont 8 × 100 m CSS + 5 s',
          'Natation 1 600 m Z2',
          'Vélo 1 h 30 Z2',
          'Vélo 1 h dont 3 × 8 min seuil',
          'Course 40 min EF',
          'Course 45 min dont 2 × 8 min seuil',
        ],
      },
      {
        focus: 'Base',
        sessions: [
          'Natation 2 000 m dont 5 × 200 m CSS + 5 s',
          'Natation 1 800 m Z2',
          'Vélo 1 h 45 Z2',
          'Brick : vélo 1 h dont 3 × 8 min seuil, puis course 15 min',
          'Course 45 min EF',
          'Course 45 min dont 8 × 1 min VMA',
        ],
      },
      {
        focus: 'Semaine légère',
        sessions: [
          'Natation 1 500 m souple',
          'Natation 1 500 m technique',
          'Vélo 1 h 15 Z2',
          'Vélo 1 h Z2',
          'Course 35 min EF',
          'Course 30 min EF et 5 lignes droites',
        ],
      },
      {
        focus: 'Développement',
        sessions: [
          'Natation 2 200 m dont 10 × 100 m CSS',
          'Natation 2 000 m Z2',
          'Vélo 2 h Z2',
          'Brick : vélo 1 h 15 dont 2 × 12 min seuil, puis course 20 min',
          'Course 45 min EF',
          'Course 50 min dont 3 × 8 min seuil',
        ],
      },
      {
        focus: 'Développement',
        sessions: [
          'Natation 2 300 m dont 6 × 200 m CSS',
          'Natation 2 000 m Z2',
          'Vélo 2 h 15 Z2',
          'Vélo 1 h 15 dont 3 × 10 min seuil',
          'Course 50 min EF',
          'Course 50 min dont 6 × 2 min VMA',
        ],
      },
      {
        focus: 'Développement',
        sessions: [
          'Natation 2 400 m dont 4 × 300 m CSS',
          'Natation 2 000 m Z2',
          'Vélo 2 h 30 Z2',
          'Brick : vélo 1 h 15 dont 20 min allure course, puis course 25 min',
          'Course 50 min EF',
          'Course 55 min dont 2 × 12 min seuil',
        ],
      },
      {
        focus: 'Semaine légère',
        sessions: [
          'Natation 1 800 m souple',
          'Natation 1 600 m technique',
          'Vélo 1 h 30 Z2',
          'Vélo 1 h dont 3 × 5 min tempo',
          'Course 40 min EF',
          'Course 35 min EF et 5 lignes droites',
        ],
      },
      {
        focus: 'Spécifique',
        sessions: [
          'Natation 2 500 m dont 3 × 500 m CSS + 3 s',
          'Natation 2 000 m Z2 en eau libre si possible',
          'Vélo 2 h 30 Z2',
          'Brick : vélo 1 h 30 dont 2 × 15 min allure course, puis course 30 min',
          'Course 50 min EF',
          'Course 55 min dont 3 × 2 000 m A10',
        ],
      },
      {
        focus: 'Spécifique',
        sessions: [
          'Natation 2 500 m dont 15 × 100 m CSS',
          'Natation 2 000 m Z2',
          'Vélo 2 h 30 Z2',
          'Brick : vélo 1 h 15 dont 30 min allure course, puis course 30 min dont 15 min A10',
          'Course 55 min EF',
          'Course 50 min dont 8 × 2 min VMA',
        ],
      },
      {
        focus: 'Affûtage',
        sessions: [
          'Natation 2 000 m dont 6 × 100 m CSS',
          'Natation 1 500 m Z2',
          'Vélo 1 h 45 Z2',
          'Brick : vélo 1 h dont 15 min allure course, puis course 15 min',
          'Course 40 min EF',
          'Course 40 min dont 4 × 1 000 m A10',
        ],
      },
      {
        focus: 'Course',
        sessions: [
          'Natation 1 200 m dont 4 × 100 m CSS',
          'Vélo 45 min Z2 dont 3 × 2 min allure course',
          'Course 20 min EF et 4 lignes droites',
          'Repos',
          'Vérifier le matériel et la transition',
          'Le triathlon M',
        ],
      },
    ],
    faq: [
      {
        question: 'Pourquoi des enchaînements ?',
        answer:
          'Courir après le vélo est différent : les jambes sont lourdes les premiers kilomètres. Les enchaînements t’y habituent et font travailler la transition.',
      },
      {
        question: 'Je n’ai que 5 heures par semaine, que retirer ?',
        answer:
          'Garde les séances de qualité et l’enchaînement, raccourcis les séances d’endurance. Supprime plutôt une natation Z2 que la sortie longue à vélo.',
      },
      {
        question: 'Et si je rate une séance ?',
        answer:
          'Ne la rattrape pas en doublant. Garde en priorité l’enchaînement et la séance de qualité du sport où tu es le plus faible.',
      },
    ],
    related: [
      { label: 'Coach triathlon en ligne', href: '/coach-triathlon' },
      { label: 'Enchaînement (brick)', href: '/lexique/enchainement' },
      { label: 'CSS', href: '/lexique/css' },
      { label: 'Calcul des zones cardiaques', href: '/outils/zones-cardiaques' },
    ],
  },
};

export function findPlan(slug: string): TrainingPlan | undefined {
  return PLANS[slug];
}
