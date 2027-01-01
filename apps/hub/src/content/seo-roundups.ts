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
    updatedAt: '2027-01-01',
    metaTitle: 'Les 7 meilleures applications de plan d’entraînement running en 2027',
    metaDescription:
      'Comparatif par l’équipe SharpIt, critères publiés : Garmin Coach, Campus Coach, Runna, TrainingPeaks… Trouve l’application qui colle à ta pratique.',
    h1: 'Les 7 meilleures applications de plan d’entraînement running en 2027',
    tagline:
      'Comparatif écrit par l’équipe SharpIt. On se classe premiers : voici nos critères, à toi de juger.',
    directAnswer:
      'En 2027, la bonne application dépend de ton matériel et de ta semaine. Si tu veux un plan qui se recale après une séance ratée et une proposition chaque matin, SharpIt (c’est nous) répond à ce besoin. Pour débuter gratuitement sur 5 ou 10 km avec une montre Garmin, Garmin Coach suffit. Si tu aimes le guidage vocal et le tapis, regarde Runna. Si tu veux une méthode expliquée en français, du 5 km au trail, Campus Coach reste une référence.',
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
        bestFor: 'Coureurs qui veulent une méthode expliquée, sur route ou en trail',
        pricing: '15 € par mois ou 119 € par an, 14 jours d’essai',
        strengths: [
          'Excellente pédagogie signée Running Addict.',
          'Communauté active et entraide francophone.',
          'Le plan s’ajuste quand tu passes une séance.',
        ],
        weaknesses: ['Centré sur la course à pied.'],
        verdict: 'Une valeur sûre pour qui ne fait que courir et aime comprendre ses séances.',
      },
      {
        rank: 4,
        name: 'Runna',
        bestFor: 'Coureurs sur tapis et amateurs de guidage vocal dynamique',
        pricing: '19,99 $ par mois ou 119,99 $ par an (prix américains), 7 jours d’essai',
        strengths: [
          'Guidage audio pendant la séance, sur le téléphone.',
          'Réalignement du plan proposé après plus de trois séances manquées.',
          'Garmin, Apple Watch, COROS, Suunto et Fitbit reliés.',
        ],
        weaknesses: ['Les messages audio ne passent pas par une montre Garmin ou COROS.'],
        verdict: 'Bien si tu aimes être guidé à l’oreille pendant tes séances.',
      },
      {
        rank: 5,
        name: 'TrainingPeaks',
        bestFor: 'Athlètes entraînés par un coach humain ou triathlètes confirmés',
        pricing:
          'Compte de base gratuit, Premium à 19,95 $ par mois ou 134,99 $ par an, plans vendus à part',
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
          'Séances déplaçables à tout moment, plan qui évolue avec tes performances.',
        ],
        weaknesses: ['Course à pied et trail seulement.'],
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
    updatedAt: '2027-01-01',
    metaTitle: 'Les 9 meilleures applications de coach triathlon par IA en 2027',
    metaDescription:
      'Comparatif par l’équipe SharpIt, critères publiés : TriDot, Transition, Theron, Humango, Athletica, MOTTIV, Garmin. Prix relevés du 25 décembre 2026 au 1er janvier 2027.',
    h1: 'Les 9 meilleures applications de coach triathlon par IA en 2027',
    tagline:
      'Comparatif écrit par l’équipe SharpIt. On se classe premiers : voici nos critères, à toi de juger.',
    directAnswer: `En 2027, neuf applications préparent un triathlon avec un plan qui s’ajuste ou un coach : SharpIt, TriDot, Transition, Theron, Humango, Athletica, Garmin Triathlon Coach, MOTTIV et TrainingPeaks. SharpIt (c’est nous, iPhone et iPad, en français et en anglais) lit ta nuit chaque matin, recale la suite quand une séance saute et passe chaque séance à ${LANDING_GATE_RULE_COUNT} règles fixes ; Pro coûte 12,99 € par mois. TriDot vise les prédictions de course. Transition et Humango existent aussi sur Android. Theron parle français et recalcule le plan seul. Garmin Triathlon Coach est inclus avec une montre compatible, et MOTTIV a un plan gratuit.`,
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
          'Une décision chaque matin, et ses raisons, trois au plus.',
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
        pricing: 'De 14,99 € à 89 € par mois, 199 € avec coach',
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
        name: 'Transition',
        bestFor: 'Triathlètes sur Android ou sur le web, ou équipés COROS, Suunto ou Wahoo',
        pricing: '19 $ par mois ou 139 $ par an (prix américains), 30 jours d’essai',
        strengths: [
          'iOS, Android et web, annoncé en 30 langues.',
          'Après une séance clé manquée, un plan ajusté est proposé et accepté en un geste.',
          'Lit la VFC, la fréquence cardiaque au repos et le sommeil.',
        ],
        weaknesses: ['Abonnement après les 30 jours d’essai.'],
        verdict: 'Le plus large en plateformes parmi les coachs IA dédiés au triathlon.',
      },
      {
        rank: 4,
        name: 'Theron',
        bestFor: 'Triathlètes francophones qui veulent un plan recalculé sans rien valider',
        pricing:
          'Environ 17,99 € par mois en zone euro, 119,99 $ par an aux États-Unis, 30 jours d’essai',
        strengths: [
          'En français, parmi sept langues.',
          'La suite du plan se recalcule seule après une séance manquée.',
          'L’intensité baisse quand la VFC ou le sommeil sont bas.',
          'Export vers Apple Watch, Garmin, COROS et Rouvy.',
        ],
        weaknesses: [
          'Abonnement après les 30 jours d’essai.',
          'Le plan change sans te demander ton accord.',
        ],
        verdict: 'Le plus proche de SharpIt, pour qui préfère l’automatique à la validation.',
      },
      {
        rank: 5,
        name: 'Humango',
        bestFor: 'Triathlètes sur Android ou équipés Polar ou Suunto',
        pricing: '16,99 $ par mois pour un sport, 28,99 $ pour le triathlon (prix américains)',
        strengths: [
          'Plans du sprint à la distance complète.',
          'Le plan s’adapte après une séance manquée, un voyage ou de la fatigue.',
          'Garmin, Apple Santé, Strava, Wahoo, Polar et Suunto reliés.',
          'Un mode pour les coachs humains qui suivent plusieurs athlètes.',
        ],
        weaknesses: [
          'Fiche App Store en anglais seulement.',
          'Le triathlon demande la formule la plus chère.',
        ],
        verdict: 'Un choix souple pour qui change souvent d’emploi du temps.',
      },
      {
        rank: 6,
        name: 'Athletica',
        bestFor: 'Athlètes à l’aise en anglais qui aiment la physiologie',
        pricing: '19,90 $ par mois, 99 $ les six mois ou 189 $ par an, deux semaines d’essai',
        strengths: [
          'Plans de 8 à 24 semaines, du sprint à la distance complète.',
          'Séances ajustées à tes performances et à ta récupération.',
          'Couvre aussi l’aviron, l’HYROX et le duathlon.',
        ],
        weaknesses: [
          'Le coach IA explique mais ne modifie pas le plan.',
          'Fiche App Store en anglais seulement.',
        ],
        verdict: 'Pour comprendre son entraînement autant que le suivre.',
      },
      {
        rank: 7,
        name: 'Garmin Triathlon Coach',
        bestFor: 'Possesseurs d’une montre Garmin compatible, du sprint au half',
        pricing: 'Inclus avec une montre Garmin compatible',
        strengths: [
          'Plans sprint, distance olympique et half, ajustés à ta course et à tes mesures.',
          'Le plan s’ajuste quand tu rates une séance.',
          'Enchaînements vélo puis course environ toutes les deux semaines.',
        ],
        weaknesses: [
          'Réservé aux montres Garmin compatibles.',
          'Garmin ne liste pas la distance complète parmi les plans.',
        ],
        verdict: 'Suffisant pour un premier sprint ou un half avec une Garmin récente.',
      },
      {
        rank: 8,
        name: 'MOTTIV',
        bestFor: 'Débutants qui veulent un plan complet sans payer',
        pricing: 'Gratuit pour une course à la fois, Premium à 19,99 $ par mois ou 179,99 $ par an',
        strengths: [
          'Plans écrits par des coachs humains.',
          'Version gratuite avec un plan personnalisé.',
          'Renforcement, mobilité et nutrition compris.',
        ],
        weaknesses: [
          'La connexion aux montres demande Premium.',
          'Pas de lecture de la VFC ou du sommeil mentionnée sur les pages lues.',
        ],
        verdict: 'Le meilleur départ gratuit, sans coach IA.',
      },
      {
        rank: 9,
        name: 'TrainingPeaks',
        bestFor: 'Triathlètes suivis par un coach humain',
        pricing:
          'Compte de base gratuit, Premium à 19,95 $ par mois ou 134,99 $ par an, plans vendus à part',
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
          'SharpIt Pro (« Rattraper ma semaine », avec ton accord), Transition, Theron, Humango et Garmin Triathlon Coach annoncent tous un plan qui s’ajuste après une séance manquée. Theron et Garmin le font seuls ; SharpIt et Transition te proposent le changement. Sur TrainingPeaks, c’est ton coach ou toi qui déplaces la séance.',
      },
      {
        question: 'Quelle application de coach triathlon est en français ?',
        answer:
          'SharpIt est écrit en français, application et aide comprises, et existe aussi en anglais. Theron et TrainingPeaks sont aussi traduits en français. Transition annonce 30 langues. Athletica, Humango et MOTTIV n’affichent que l’anglais sur leur fiche App Store (25 décembre 2026).',
      },
      {
        question: 'Existe-t-il un coach triathlon IA gratuit ?',
        answer:
          'MOTTIV offre un plan gratuit pour une course à la fois, écrit par des coachs, et Garmin Triathlon Coach est inclus avec une montre Garmin compatible. Chez SharpIt, le journal, les mesures et la proposition du matin sont gratuits, avec une semaine écrite par le coach tous les 30 jours ; le plan complet et le coach sont dans Pro, à 12,99 € par mois.',
      },
      {
        question: 'Une application peut-elle préparer un Ironman ?',
        answer:
          'SharpIt, TriDot, Transition, Theron, Humango, Athletica et MOTTIV annoncent des plans jusqu’à la distance complète. Garmin Triathlon Coach liste le sprint, la distance olympique et le half.',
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
