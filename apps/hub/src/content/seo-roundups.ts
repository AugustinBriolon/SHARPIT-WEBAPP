import { LANDING_GATE_RULE_COUNT } from '@sharpit/app/lib/landing/landing-copy';

export type AppReview = {
  rank: number;
  name: string;
  bestFor: string;
  pricing: string;
  strengths: string[];
  weaknesses: string[];
  verdict: string;
};

export type RoundupData = {
  slug: string;
  /** Last real edit of this copy, as YYYY-MM-DD: the sitemap and the page show it. Bump it with the copy. */
  updatedAt: string;
  metaTitle: string;
  metaDescription: string;
  h1: string;
  tagline: string;
  directAnswer: string;
  apps: AppReview[];
  selectionCriteria: string[];
  faq: { question: string; answer: string }[];
};

// Written by the SharpIt team: the ranking is ours and says so; competitor prices and
// limits stay generic until a dated public source backs them.
export const ROUNDUPS: Record<string, RoundupData> = {
  'meilleures-applications-plan-entrainement-running': {
    slug: 'meilleures-applications-plan-entrainement-running',
    updatedAt: '2026-12-16',
    metaTitle: 'Les 7 meilleures applications de plan d’entraînement running en 2026',
    metaDescription:
      'Comparatif par l’équipe SharpIt, critères publiés : Garmin Coach, Campus Coach, Runna, TrainingPeaks… Trouve l’application qui colle à ta pratique.',
    h1: 'Les 7 meilleures applications de plan d’entraînement running en 2026',
    tagline:
      'Comparatif écrit par l’équipe SharpIt. On se classe premiers : voici nos critères, à toi de juger.',
    directAnswer:
      'En 2026, la bonne application dépend de ton matériel et de ta semaine. Si tu veux un plan qui se recale après une séance ratée et une proposition chaque matin, SharpIt (c’est nous) répond à ce besoin. Pour débuter gratuitement sur 5 ou 10 km avec une montre Garmin, Garmin Coach suffit. Si tu aimes le guidage vocal et le tapis, regarde Runna. Si tu veux des plans par allures fixes avec une pédagogie poussée, Campus Coach reste une référence.',
    selectionCriteria: [
      'Capacité d’adaptation en cas de séance ratée ou d’imprévu d’agenda.',
      'Lecture de la récupération (sommeil, fréquence cardiaque, VFC).',
      'Contrôles de charge et d’espacement des séances intenses.',
      'Facilité d’envoi des séances vers les montres de sport (Garmin, Apple Watch).',
      'Rapport qualité / prix et clarté de l’offre.',
    ],
    apps: [
      {
        rank: 1,
        name: 'SharpIt',
        bestFor: 'Triathlètes et coureurs qui préparent une course avec une semaine chargée',
        pricing: 'Gratuit (données) · Pro 12,99 €/mois ou 99,99 €/an, sans engagement',
        strengths: [
          'Un plan qui se recale dès qu’une séance saute (Pro).',
          'Une proposition chaque matin pour alléger ou garder la séance selon ta nuit.',
          `${LANDING_GATE_RULE_COUNT} règles vérifiées avant chaque séance.`,
          'Garmin, Apple Santé, Strava, Withings reliés.',
        ],
        weaknesses: [
          'Pas de guidage audio dans les écouteurs (tout passe par la montre).',
          'Pensé pour les sportifs réguliers plutôt que les sédentaires complets.',
          'Pas d’application Android.',
          'Coach IA réservé à Pro.',
          'Garmin : les données arrivent à partir de la connexion, sans historique.',
        ],
        verdict: 'Pour l’athlète qui prépare un objectif avec une semaine chargée.',
      },
      {
        rank: 2,
        name: 'Garmin Coach / Suggestions Quotidiennes',
        bestFor: 'Débutants avec montre Garmin ne souhaitant rien payer en plus',
        pricing: 'Gratuit (inclus avec la montre Garmin)',
        strengths: [
          'Intégration matérielle parfaite avec la montre.',
          'Suggestions quotidiennes (DSW) basées sur la charge.',
          'Zéro abonnement supplémentaire.',
        ],
        weaknesses: ['Réservé aux possesseurs d’une montre Garmin.'],
        verdict: 'Très bien pour faire son premier 10 km avec une montre Garmin.',
      },
      {
        rank: 3,
        name: 'Campus Coach',
        bestFor: 'Coureurs appréciant la pédagogie et les plans par allures précises',
        pricing: 'Abonnement payant (tarif sur leur site)',
        strengths: [
          'Excellente pédagogie signée Running Addict.',
          'Communauté active et entraide francophone.',
          'Plans personnalisés selon son chrono de référence.',
        ],
        weaknesses: ['Centré sur la course à pied.'],
        verdict:
          'Une valeur sûre pour les coureurs disciplinés capables de suivre un planning sans trop d’aléas.',
      },
      {
        rank: 4,
        name: 'Runna',
        bestFor: 'Coureurs sur tapis et amateurs de guidage vocal dynamique',
        pricing: 'Abonnement payant (tarif sur leur site)',
        strengths: [
          'Guidage audio très immersif pendant les fractionnés.',
          'Compatibilité tapis de course bien pensée.',
          'Interface moderne et engageante.',
        ],
        weaknesses: ['Abonnement payant.'],
        verdict: 'Bien si tu aimes être guidé à l’oreille pendant tes séances.',
      },
      {
        rank: 5,
        name: 'TrainingPeaks',
        bestFor: 'Athlètes entraînés par un coach humain ou triathlètes confirmés',
        pricing: 'Version gratuite limitée, Premium payant, plans vendus à part',
        strengths: [
          'Standard mondial pour l’analyse avancée (TSS, ATL, CTL).',
          'Plateforme idéale pour communiquer avec un véritable entraîneur.',
        ],
        weaknesses: [
          'Beaucoup de métriques à apprendre pour un amateur.',
          'Pensé d’abord pour travailler avec un coach humain.',
        ],
        verdict: 'La référence pour travailler avec un coach humain.',
      },
      {
        rank: 6,
        name: 'Kiprun Pacer (Decathlon)',
        bestFor: 'Préparation marathon premier prix avec une approche simplifiée',
        pricing: 'Gratuit',
        strengths: [
          'Totalement gratuit.',
          'Algorithme simple d’estimation des chronos.',
          'Synchronisation avec la plupart des montres du marché.',
        ],
        weaknesses: [
          'Personnalisation basique.',
          'Manque de profondeur pour les coureurs intermédiaires et avancés.',
        ],
        verdict: 'Une belle initiative gratuite pour boucler son premier marathon sans se ruiner.',
      },
      {
        rank: 7,
        name: 'Nike Run Club (NRC)',
        bestFor: 'Course plaisir sans objectif de performance stricte',
        pricing: 'Gratuit',
        strengths: [
          'Séances audio guidées par des coachs et athlètes inspirants.',
          'Expérience utilisateur soignée et bienveillante.',
        ],
        weaknesses: ['Pensé pour courir pour le plaisir plutôt que pour un objectif chronométré.'],
        verdict: 'Parfait pour se remettre au sport avec le sourire.',
      },
    ],
    faq: [
      {
        question: 'Quelle est la meilleure application de running gratuite ?',
        answer:
          'Si tu as une montre Garmin, Garmin Coach est une bonne option sans frais. Pour courir au feeling sans montre, Nike Run Club est une bonne option gratuite.',
      },
      {
        question: 'Une application peut-elle remplacer un entraîneur humain ?',
        answer:
          'Pour beaucoup d’amateurs, une app qui recale le plan suffit. Un coach humain reste utile pour un objectif élite ou une blessure. SharpIt Pro coûte 12,99 €/mois.',
      },
    ],
  },
  'meilleures-applications-coach-triathlon-ia': {
    slug: 'meilleures-applications-coach-triathlon-ia',
    updatedAt: '2026-12-24',
    metaTitle: 'Les 5 meilleures applications de coach triathlon par IA en 2026',
    metaDescription:
      'Comparatif par l’équipe SharpIt, critères publiés : SharpIt, TriDot, Humango, Garmin Triathlon Coach, TrainingPeaks. Distances, montres, adaptation du plan.',
    h1: 'Les 5 meilleures applications de coach triathlon par IA en 2026',
    tagline:
      'Comparatif écrit par l’équipe SharpIt. On se classe premiers : voici nos critères, à toi de juger.',
    directAnswer: `En 2026, cinq applications construisent un plan triathlon qui s’adapte : SharpIt, TriDot, Humango, Garmin Triathlon Coach et TrainingPeaks. SharpIt (c’est nous, iPhone, en français et en anglais) relit ta semaine chaque matin, recale la suite quand une séance saute et passe chaque séance à ${LANDING_GATE_RULE_COUNT} règles fixes ; Pro coûte 12,99 € par mois. TriDot vise l’athlète qui veut des prédictions de course et annonce plus de 20 ans de données. Humango couvre du sprint à la distance complète avec de nombreuses montres. Garmin Triathlon Coach est inclus avec une montre Garmin compatible, du sprint au half. TrainingPeaks reste l’outil pour travailler avec un coach humain.`,
    selectionCriteria: [
      'Le plan se recale-t-il seul après une séance ratée, et te demande-t-il ton accord ?',
      'Lecture de la récupération du matin (sommeil, fréquence cardiaque, VFC).',
      'Enchaînements vélo puis course planifiés comme une seule séance.',
      'Distances couvertes, du sprint à la distance complète.',
      'Montres et sources reliées (Garmin, Apple Watch, Strava).',
      'Langue de l’application et clarté du prix.',
    ],
    apps: [
      {
        rank: 1,
        name: 'SharpIt',
        bestFor: 'Triathlètes qui préparent une course avec une semaine chargée',
        pricing: 'Gratuit (données) · Pro 12,99 €/mois ou 99,99 €/an, sans engagement',
        strengths: [
          'Un plan qui se recale dès qu’une séance saute, rien ne change sans ton accord (Pro).',
          'Une décision chaque matin, trois raisons au plus et un niveau de confiance.',
          `${LANDING_GATE_RULE_COUNT} règles vérifiées avant chaque séance.`,
          'Un enchaînement vélo puis course est planifié et relu comme une seule séance.',
          'Garmin, Apple Santé, Strava, Withings et Google Agenda reliés. En français et en anglais.',
        ],
        weaknesses: [
          'iPhone et iPad seulement, pas d’application Android.',
          'Coach IA et plan réservés à Pro.',
          'Garmin : les données arrivent à partir de la connexion, sans historique.',
          'Application récente, petite communauté.',
        ],
        verdict:
          'Pour le triathlète dont la semaine déraille souvent et qui veut savoir pourquoi le plan change.',
      },
      {
        rank: 2,
        name: 'TriDot',
        bestFor: 'Triathlètes qui aiment les chiffres et les prédictions de course',
        pricing: 'Abonnement payant, plusieurs formules dont une avec coach (tarif sur leur site)',
        strengths: [
          'Annonce un moteur nourri par plus de 20 ans de données d’athlètes.',
          'Prédiction et allures de course (RaceX), score d’exécution des séances (TrainX).',
          'Zones ajustées à la chaleur, l’humidité et l’altitude.',
          'Fonctionne avec Garmin, Apple Watch, COROS et Wahoo.',
        ],
        weaknesses: [
          'La formule d’entrée couvre une course sprint ou olympique ; les autres distances demandent une formule supérieure.',
        ],
        verdict: 'Le choix de l’athlète qui veut une stratégie de course chiffrée.',
      },
      {
        rank: 3,
        name: 'Humango',
        bestFor: 'Triathlètes hors iPhone ou équipés Polar, Suunto, COROS',
        pricing: 'Abonnement payant (tarif sur leur site)',
        strengths: [
          'Plans du sprint à la distance complète, Xterra compris.',
          'Le plan s’adapte après une séance manquée, une maladie ou de la fatigue.',
          'Garmin, Apple Santé, Strava, Wahoo, Polar, Suunto et COROS reliés.',
          'Plan d’allures pour le jour de la course.',
        ],
        weaknesses: ['Abonnement payant.'],
        verdict: 'Le plus large en montres et en distances.',
      },
      {
        rank: 4,
        name: 'Garmin Triathlon Coach',
        bestFor: 'Possesseurs d’une montre Garmin compatible, du sprint au half',
        pricing: 'Inclus avec une montre Garmin compatible',
        strengths: [
          'Plans sprint, distance olympique et half, ajustés à ta course et à tes mesures.',
          'Le plan s’ajuste quand tu rates une séance.',
          'Séances envoyées sur la montre, sans autre abonnement.',
        ],
        weaknesses: [
          'Réservé aux montres Garmin compatibles.',
          'Garmin ne liste pas la distance complète parmi les plans.',
        ],
        verdict: 'Suffisant pour un premier sprint ou un half avec une Garmin récente.',
      },
      {
        rank: 5,
        name: 'TrainingPeaks',
        bestFor: 'Triathlètes suivis par un coach humain',
        pricing: 'Version gratuite limitée, Premium payant, plans vendus à part',
        strengths: [
          'Standard mondial pour l’analyse de la charge (TSS, ATL, CTL).',
          'Plateforme pensée pour échanger avec un entraîneur.',
        ],
        weaknesses: [
          'Pensé d’abord pour travailler avec un coach humain.',
          'Beaucoup de métriques à apprendre pour un amateur.',
        ],
        verdict: 'La référence pour travailler avec un coach humain.',
      },
    ],
    faq: [
      {
        question: 'Quelle application de triathlon recale le plan après une séance ratée ?',
        answer:
          'SharpIt Pro (« Rattraper ma semaine », avec ton accord), Humango et Garmin Triathlon Coach annoncent tous un plan qui s’ajuste après une séance manquée. Sur TrainingPeaks, c’est ton coach ou toi qui déplaces la séance.',
      },
      {
        question: 'Quelle application de coach triathlon est en français ?',
        answer:
          'SharpIt est écrit en français, application et aide comprises, et l’application existe aussi en anglais. Pour les autres, vérifie la langue sur leur fiche App Store avant de t’abonner.',
      },
      {
        question: 'Existe-t-il un coach triathlon IA gratuit ?',
        answer:
          'Garmin Triathlon Coach est inclus avec une montre Garmin compatible. Chez SharpIt, le journal, les mesures et la proposition du matin sont gratuits, avec une semaine écrite par le coach tous les 30 jours ; le plan complet et le coach sont dans Pro, à 12,99 € par mois.',
      },
      {
        question: 'Une application peut-elle préparer un Ironman ?',
        answer:
          'TriDot et Humango annoncent des plans jusqu’à la distance complète. Garmin Triathlon Coach liste le sprint, la distance olympique et le half.',
      },
    ],
  },
};

export function allRoundupSlugs(): string[] {
  return Object.keys(ROUNDUPS);
}

export function findRoundup(slug: string): RoundupData | undefined {
  return ROUNDUPS[slug];
}
