import { LANDING_GATE_RULE_COUNT } from '@sharpit/app/lib/landing/landing-copy';

export type CompetitorComparisonRow = {
  feature: string;
  sharpit: string;
  competitor: string;
  winner: 'sharpit' | 'competitor' | 'draw';
};

export type FaqItem = {
  question: string;
  answer: string;
};

export type CompetitorData = {
  slug: string;
  /** Last real edit of this copy, as YYYY-MM-DD: the sitemap and the page show it. Bump it with the copy. */
  updatedAt: string;
  name: string;
  metaTitle: string;
  metaDescription: string;
  h1: string;
  tagline: string;
  directAnswer: string;
  honestCompetitorStrengths: string[];
  sharpitSolution: string;
  comparisonRows: CompetitorComparisonRow[];
  faq: FaqItem[];
};

// Competitor cells only state what their public pages show; unverified features stay out.
export const COMPETITORS: Record<string, CompetitorData> = {
  runna: {
    slug: 'runna',
    updatedAt: '2026-12-16',
    name: 'Runna',
    metaTitle: 'Alternative à Runna : un plan qui se répare quand tu rates une séance',
    metaDescription:
      'Une séance saute ? SharpIt réorganise ta semaine et te propose chaque matin d’alléger la séance si ta nuit a été mauvaise.',
    h1: 'Alternative à Runna : SharpIt répare ton plan quand la semaine déraille',
    tagline: 'Un plan qui suit ta semaine réelle.',
    directAnswer: `Runna est réputé pour son guidage audio et ses séances sur tapis. SharpIt lit chaque matin ta nuit et ta VFC, puis te propose d’alléger ou de garder la séance. Si tu rates un entraînement, « Rattraper ma semaine » réorganise la suite, vérifiée par ${LANDING_GATE_RULE_COUNT} règles (espacement des séances intenses, charge hebdomadaire…).`,
    honestCompetitorStrengths: [
      'Guidage audio dynamique d’excellente qualité pour les séances de fractionné.',
      'Plans adaptés pour le tapis de course (treadmill workouts).',
      'Forte communauté anglophone et interface visuellement réussie.',
    ],
    sharpitSolution: `Avant d’afficher une séance, SharpIt la passe à ${LANDING_GATE_RULE_COUNT} contrôles : au plus 2 à 3 séances intenses par semaine, 24 h d’écart au minimum, charge hebdomadaire plafonnée. Une séance ratée ? « Rattraper ma semaine » (SharpIt Pro) recale la suite en un geste.`,
    comparisonRows: [
      {
        feature: 'Gestion d’une séance manquée',
        sharpit: '« Rattraper ma semaine », en un geste (Pro)',
        competitor: 'Décalage manuel',
        winner: 'sharpit',
      },
      {
        feature: 'Contrôles avant chaque séance',
        sharpit: `${LANDING_GATE_RULE_COUNT} règles vérifiées avant chaque séance`,
        competitor: 'Progression fixée par le plan',
        winner: 'draw',
      },
      {
        feature: 'Synchronisation Garmin',
        sharpit:
          'Lecture des séances et nuits dès la connexion + envoi des séances sur la montre (Pro)',
        competitor: 'Envoi des séances structurées',
        winner: 'draw',
      },
      {
        feature: 'Guidage vocal audio immersif',
        sharpit: 'Pas de guidage audio : ta Garmin affiche les étapes (Pro)',
        competitor: 'Cues audio riches dans les écouteurs',
        winner: 'competitor',
      },
    ],
    faq: [
      {
        question: 'Pourquoi changer de Runna pour SharpIt ?',
        answer:
          'Si tu prépares un objectif et que ta semaine déraille souvent (boulot, enfants, fatigue), SharpIt garde ton plan debout.',
      },
      {
        question: 'Comment SharpIt limite-t-il la surcharge ?',
        answer: `${LANDING_GATE_RULE_COUNT} contrôles avant chaque séance : 24 h d’écart au minimum entre deux séances intenses, charge hebdomadaire plafonnée. Et chaque matin, une proposition d’alléger si ta nuit ou ta VFC sortent de ton habitude. Tu gardes le dernier mot.`,
      },
      {
        question: 'Mes séances SharpIt vont-elles sur ma montre Garmin ?',
        answer:
          'Oui, pour les séances de course, de vélo et de natation. SharpIt lit tes nuits et tes séances dans Garmin Connect, et tu envoies une séance prévue sur la montre depuis son menu, avec ses étapes et ses cibles calculées d’après tes seuils. L’envoi demande un compte Garmin relié et SharpIt Pro. Les données Garmin arrivent à partir de la connexion (pas d’historique).',
      },
    ],
  },
  'campus-coach': {
    slug: 'campus-coach',
    updatedAt: '2026-11-26',
    name: 'Campus Coach',
    metaTitle: 'Alternative à Campus Coach : un plan qui se recale après un imprévu',
    metaDescription:
      'SharpIt recale ta semaine quand une séance saute, te propose chaque matin d’alléger selon ta nuit, et prépare course, vélo et natation dans un seul plan.',
    h1: 'Alternative à Campus Coach : ton plan se recale quand une séance saute',
    tagline:
      'Le plan suit ta semaine réelle. Tu prépares un triathlon ? Course, vélo, natation dans un seul plan.',
    directAnswer:
      'Campus Coach est reconnu pour sa méthode et ses allures cibles. SharpIt ajoute deux choses : chaque matin, une proposition selon ta nuit et ta VFC (Apple Santé, Garmin, Withings) ; après une séance ratée, « Rattraper ma semaine » recale la suite en gardant les séances clés.',
    honestCompetitorStrengths: [
      'Pédagogie remarquable issue de la communauté Running Addict.',
      'Séances variées avec calcul précis des allures selon ton chrono de référence.',
      'Excellente communauté francophone et entraide entre coureurs.',
    ],
    sharpitSolution:
      'Dès qu’une séance saute, « Rattraper ma semaine » (SharpIt Pro) te propose une nouvelle fin de semaine qui garde les séances clés. Et chaque matin, SharpIt lit ta nuit et te propose d’alléger la séance si besoin. Rien ne change sans ton accord.',
    comparisonRows: [
      {
        feature: 'Réorganisation après imprévu',
        sharpit: 'Proposée en un geste, séances clés gardées (Pro)',
        competitor: 'Ajustement manuel dans le calendrier',
        winner: 'sharpit',
      },
      {
        feature: 'Lecture du sommeil et de la VFC',
        sharpit: 'Oui, chaque matin dès que ta nuit est lue',
        competitor: 'Plan construit sur ton chrono de référence',
        winner: 'draw',
      },
      {
        feature: 'Calcul des allures cibles',
        sharpit: 'Séance allégée selon la forme du jour',
        competitor: 'Allures fixes déterminées au départ',
        winner: 'draw',
      },
      {
        feature: 'Préparation multi-sports (Triathlon)',
        sharpit: 'Course, vélo, natation dans un seul plan',
        competitor: 'Focalisé principalement sur la course à pied',
        winner: 'sharpit',
      },
      {
        feature: 'Contenu vidéo et conseils pédagogiques',
        sharpit: 'Justifications synthétiques des décisions',
        competitor: 'Richesse des vidéos et guides d’entraînement',
        winner: 'competitor',
      },
    ],
    faq: [
      {
        question: 'En quoi SharpIt est-il différent de Campus Coach ?',
        answer:
          'SharpIt regarde ta nuit chaque matin et recale le plan dès qu’une séance saute. Il prépare aussi course, vélo et natation dans un seul plan.',
      },
      {
        question: 'Puis-je préparer un marathon ou un triathlon avec SharpIt ?',
        answer:
          'Oui. SharpIt construit ta montée en charge jusqu’à ta course, choisit 2 à 3 séances clés par semaine et les garde en priorité quand une semaine déraille.',
      },
    ],
  },
  trainingpeaks: {
    slug: 'trainingpeaks',
    updatedAt: '2026-12-16',
    name: 'TrainingPeaks',
    metaTitle: 'Alternative à TrainingPeaks : un plan qui se recale sans coach',
    metaDescription:
      'TrainingPeaks excelle quand un coach humain ajuste ton plan. Sans coach, SharpIt recale ta semaine quand une séance saute et relit ta forme chaque matin.',
    h1: 'Alternative à TrainingPeaks : ton plan se recale même sans coach',
    tagline: 'Pour le triathlète qui s’entraîne seul et dont la semaine bouge.',
    directAnswer: `TrainingPeaks est l’outil de référence des athlètes suivis par un coach humain : c’est le coach qui ajuste le plan, et les plans du catalogue se vendent à part. Sans coach, une séance ratée se décale à la main. SharpIt fait ce travail pour toi : chaque matin, il relit ta nuit et ta charge et propose de garder ou d’alléger la séance ; quand une séance saute, il recale la fin de ta semaine. ${LANDING_GATE_RULE_COUNT} règles fixes vérifient chaque séance.`,
    honestCompetitorStrengths: [
      'La plateforme de travail de nombreux coachs d’endurance, avec un suivi de charge très complet.',
      'Un grand catalogue de plans écrits par des coachs, pour toutes les distances.',
      'Des offres avec coach humain, dont les ajustements de plan sont inclus chaque mois.',
    ],
    sharpitSolution: `SharpIt n’attend pas qu’un coach repasse : le matin, une proposition d’alléger ou de garder la séance, avec ses raisons ; après une séance clé manquée, « Rattraper ma semaine » (SharpIt Pro) recale la suite, vérifiée par ${LANDING_GATE_RULE_COUNT} règles.`,
    comparisonRows: [
      {
        feature: 'Ajustement du plan',
        sharpit: 'Proposé par le coach IA, validé par toi',
        competitor: 'Fait par ton coach humain, selon l’offre choisie',
        winner: 'draw',
      },
      {
        feature: 'Séance manquée sans coach',
        sharpit: '« Rattraper ma semaine », en un geste (Pro)',
        competitor: 'Décalage manuel',
        winner: 'sharpit',
      },
      {
        feature: 'Plans d’entraînement',
        sharpit: 'Construits vers ta course, inclus dans Pro',
        competitor: 'Catalogue de plans vendus à part',
        winner: 'draw',
      },
      {
        feature: 'Coach humain',
        sharpit: 'Non, mais un coach peut travailler à côté',
        competitor: 'Offres coachées disponibles',
        winner: 'competitor',
      },
      {
        feature: 'Prix de l’abonnement athlète',
        sharpit: '12,99 € par mois ou 99,99 € par an',
        competitor: 'Premium à 19,95 $ par mois ou 134,99 $ par an (page tarifs, 9 décembre 2026)',
        winner: 'draw',
      },
    ],
    faq: [
      {
        question: 'Puis-je garder TrainingPeaks et utiliser SharpIt ?',
        answer:
          'Oui. Si un coach humain te suit sur TrainingPeaks, SharpIt lit tes séances et ta forme depuis ta montre, à côté, et rien ne change dans ton plan SharpIt sans ton accord.',
      },
      {
        question: 'SharpIt suit-il la charge comme TrainingPeaks ?',
        answer:
          'SharpIt suit ta charge d’entraînement et ta forme, et lit tes mesures du matin contre tes quatorze derniers jours pour décider de la séance du jour.',
      },
      {
        question: 'Pour qui TrainingPeaks reste le meilleur choix ?',
        answer:
          'Pour l’athlète qui travaille avec un coach humain sur cette plateforme : c’est là que son coach planifie et ajuste.',
      },
    ],
  },
  tridot: {
    slug: 'tridot',
    updatedAt: '2026-12-24',
    name: 'TriDot',
    metaTitle: 'Alternative à TriDot : un coach triathlon IA en français',
    metaDescription:
      'TriDot optimise ton triathlon avec beaucoup de données. SharpIt, en français sur iPhone, relit ta forme chaque matin et recale ta semaine quand une séance saute.',
    h1: 'Alternative à TriDot : un coach triathlon IA en français, qui te laisse le dernier mot',
    tagline: 'Un plan piloté par tes données, pensé pour le triathlète amateur francophone.',
    directAnswer: `TriDot est une plateforme d’entraînement triathlon par IA qui ajuste les intensités à ton environnement (chaleur, humidité, altitude), avec des offres de 14,99 € à 89 € par mois et une formule avec coach humain. SharpIt vise le même triathlète amateur, en français : chaque matin, une décision sur la séance du jour avec ses raisons, une semaine recalée quand une séance saute, et ${LANDING_GATE_RULE_COUNT} règles fixes qui vérifient chaque séance. Rien ne change sans ton accord.`,
    honestCompetitorStrengths: [
      'Une plateforme pensée d’abord pour le triathlon, du Sprint aux longues distances.',
      'Des intensités ajustées à la température, à l’humidité et à l’altitude.',
      'Une formule avec coach dédié pour qui veut un humain en plus de l’IA.',
    ],
    sharpitSolution: `SharpIt montre pourquoi : chaque proposition arrive avec trois raisons au plus et un niveau de confiance. Une séance clé saute ? « Rattraper ma semaine » (Pro) recale la suite, vérifiée par ${LANDING_GATE_RULE_COUNT} règles. L’app, le coach et l’aide parlent français.`,
    comparisonRows: [
      {
        feature: 'Langue',
        sharpit: 'Français et anglais',
        competitor: 'Non précisé sur leur site',
        winner: 'sharpit',
      },
      {
        feature: 'Environnement',
        sharpit: 'Conditions extérieures lues dans la décision du jour',
        competitor: 'Intensités normalisées selon chaleur, humidité et altitude',
        winner: 'competitor',
      },
      {
        feature: 'Décision du matin expliquée',
        sharpit: 'Trois raisons au plus et un niveau de confiance',
        competitor: 'Séances suivantes adaptées automatiquement',
        winner: 'draw',
      },
      {
        feature: 'Plateformes',
        sharpit: 'iPhone et iPad, et un carnet web',
        competitor: 'iPhone et Android',
        winner: 'competitor',
      },
      {
        feature: 'Prix',
        sharpit: '12,99 € par mois ou 99,99 € par an',
        competitor: 'De 14,99 € à 89 € par mois, 199 € avec coach (page tarifs, 9 décembre 2026)',
        winner: 'draw',
      },
    ],
    faq: [
      {
        question: 'SharpIt prépare-t-il les mêmes distances que TriDot ?',
        answer:
          'SharpIt prépare le Sprint, le M, le 70.3 et l’Ironman, avec un objectif de temps si tu veux.',
      },
      {
        question: 'Faut-il une montre ?',
        answer:
          'Il te faut une source de séances : Apple Watch (par Apple Santé), Garmin ou Strava. Pour les mesures du matin : Apple Santé, Garmin ou Withings.',
      },
      {
        question: 'Pour qui TriDot reste un bon choix ?',
        answer:
          'Pour le triathlète anglophone qui veut des intensités ajustées à la chaleur et à l’altitude, ou une formule avec coach humain.',
      },
    ],
  },
};

export function allCompetitorSlugs(): string[] {
  return Object.keys(COMPETITORS);
}

export function findCompetitor(slug: string): CompetitorData | undefined {
  return COMPETITORS[slug];
}
