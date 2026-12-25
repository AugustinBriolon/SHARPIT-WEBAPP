import { LANDING_GATE_RULE_COUNT } from '@sharpit/app/lib/landing/landing-copy';
import { WATCH_ANSWER } from './seo-pillars';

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
    updatedAt: '2026-12-25',
    name: 'Runna',
    metaTitle: 'Alternative à Runna : un plan qui se répare quand tu rates une séance',
    metaDescription:
      'Une séance saute ? SharpIt réorganise ta semaine et te propose chaque matin d’alléger la séance si ta nuit a été mauvaise.',
    h1: 'Alternative à Runna\u00a0: SharpIt répare ton plan quand la semaine déraille',
    tagline: 'Un plan qui suit ta semaine réelle.',
    directAnswer: `Runna est réputé pour son guidage audio et ses séances sur tapis. SharpIt lit chaque matin ta nuit et ta VFC, puis te propose d’alléger ou de garder la séance. Si tu rates un entraînement, « Rattraper ma semaine » réorganise la suite, vérifiée par ${LANDING_GATE_RULE_COUNT} règles (espacement des séances intenses, charge hebdomadaire…).`,
    honestCompetitorStrengths: [
      'Guidage audio dynamique d’excellente qualité pour les séances de fractionné.',
      'Plans adaptés pour le tapis de course (treadmill workouts).',
      'Une app traduite en huit langues, dont le français, reliée à Garmin, Apple Watch, COROS, Suunto et Fitbit.',
    ],
    sharpitSolution: `Avant d’afficher une séance, SharpIt la passe à ${LANDING_GATE_RULE_COUNT} contrôles : au plus 2 à 3 séances intenses par semaine, 24 h d’écart au minimum, charge hebdomadaire plafonnée. Une séance ratée ? « Rattraper ma semaine » (SharpIt Pro) recale la suite en un geste.`,
    comparisonRows: [
      {
        feature: 'Gestion d’une séance manquée',
        sharpit: '« Rattraper ma semaine », en un geste (Pro)',
        competitor:
          'Séance à déplacer dans le calendrier ; réalignement du plan proposé après plus de trois séances manquées',
        winner: 'draw',
      },
      {
        feature: 'Contrôles avant chaque séance',
        sharpit: `${LANDING_GATE_RULE_COUNT} règles vérifiées avant chaque séance`,
        competitor: 'Plans écrits par des coachs, adaptés à tes performances',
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
      {
        feature: 'Prix',
        sharpit: '12,99 € par mois ou 99,99 € par an',
        competitor:
          '19,99 $ par mois ou 119,99 $ par an aux États-Unis (page tarifs, 25 décembre 2026)',
        winner: 'draw',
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
    updatedAt: '2026-12-25',
    name: 'Campus Coach',
    metaTitle: 'Alternative à Campus Coach : un plan qui se recale après un imprévu',
    metaDescription:
      'SharpIt recale ta semaine quand une séance saute, te propose chaque matin d’alléger selon ta nuit, et prépare course, vélo et natation dans un seul plan.',
    h1: 'Alternative à Campus Coach : ton plan se recale quand une séance saute',
    tagline:
      'Le plan suit ta semaine réelle. Tu prépares un triathlon ? Course, vélo, natation dans un seul plan.',
    directAnswer:
      'Campus Coach prépare la course et le trail avec des coachs connus, dont Running Addict, et ajuste la suite du plan quand tu passes une séance. SharpIt diffère sur deux points : chaque matin, une proposition selon ta nuit et ta VFC (Apple Santé ou Garmin) ; et la course, le vélo et la natation dans un seul plan. Après une séance ratée, « Rattraper ma semaine » te montre la nouvelle fin de semaine et attend ton accord.',
    honestCompetitorStrengths: [
      'Pédagogie remarquable issue de la communauté Running Addict.',
      'Des programmes du 5 km au marathon, trail et backyard ultra compris.',
      'Excellente communauté francophone et entraide entre coureurs.',
    ],
    sharpitSolution:
      'Dès qu’une séance saute, « Rattraper ma semaine » (SharpIt Pro) te propose une nouvelle fin de semaine qui garde les séances clés. Et chaque matin, SharpIt lit ta nuit et te propose d’alléger la séance si besoin. Rien ne change sans ton accord.',
    comparisonRows: [
      {
        feature: 'Réorganisation après imprévu',
        sharpit: 'Proposée en un geste, séances clés gardées (Pro)',
        competitor: 'Séance à passer dans l’app, le plan s’ajuste ensuite',
        winner: 'draw',
      },
      {
        feature: 'Lecture du sommeil et de la VFC',
        sharpit: 'Oui, chaque matin dès que ta nuit est lue',
        competitor: 'Non mentionnée sur les pages lues',
        winner: 'draw',
      },
      {
        feature: 'Prix',
        sharpit: '12,99 € par mois ou 99,99 € par an',
        competitor: '15 € par mois ou 119 € par an (site Campus Coach, 25 décembre 2026)',
        winner: 'draw',
      },
      {
        feature: 'Préparation multi-sports (Triathlon)',
        sharpit: 'Course, vélo, natation dans un seul plan',
        competitor: 'Course à pied et trail',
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
          'SharpIt regarde ta nuit chaque matin et te demande ton accord avant chaque changement. Il prépare aussi course, vélo et natation dans un seul plan. Campus Coach va plus loin sur le trail, les vidéos et la communauté.',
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
    updatedAt: '2026-12-25',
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
        competitor: 'Premium à 19,95 $ par mois ou 134,99 $ par an (page tarifs, 25 décembre 2026)',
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
    updatedAt: '2026-12-25',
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
        competitor: 'De 14,99 € à 89 € par mois, 199 € avec coach (page tarifs, 25 décembre 2026)',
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
        answer: WATCH_ANSWER,
      },
      {
        question: 'Pour qui TriDot reste un bon choix ?',
        answer:
          'Pour le triathlète anglophone qui veut des intensités ajustées à la chaleur et à l’altitude, ou une formule avec coach humain.',
      },
    ],
  },
  // Runna, Campus Coach: runna.com, support.runna.com, campus.coach and faq.campus.coach, same day.
  // Read on 25 December 2026: transition.fun (home, pricing, best-apps article), theron.app,
  // athletica.ai (home, triathlon, pricing), mymottiv.com (home, pricing) and their App Store pages.
  transition: {
    slug: 'transition',
    updatedAt: '2026-12-25',
    name: 'Transition',
    metaTitle: 'Alternative à Transition : un coach triathlon IA en français',
    metaDescription:
      'Transition couvre iOS, Android et le web. SharpIt, en français sur iPhone et iPad, montre ses raisons chaque matin et garde une version sans abonnement.',
    h1: 'Alternative à Transition\u00a0: un coach triathlon IA qui montre ses raisons',
    tagline: 'Deux coachs IA pour triathlètes, deux façons de décider.',
    directAnswer: `Transition est un coach triathlon par IA sur iOS, Android et le web, du sprint à la distance complète, à 19 $ par mois ou 139 $ par an après 30 jours d’essai. Il propose un plan ajusté quand une séance clé saute. SharpIt fait de même sur iPhone et iPad, en français : trois raisons au plus chaque matin, un niveau de confiance et ${LANDING_GATE_RULE_COUNT} règles fixes publiées. Le journal, la proposition du matin et une semaine tous les 30 jours restent sans abonnement.`,
    honestCompetitorStrengths: [
      'Une app iOS, Android et web, annoncée en 30 langues.',
      'Un plan ajusté proposé après une séance clé manquée, accepté en un geste.',
      'Beaucoup d’appareils reliés : Garmin, Apple Watch, COROS, Suunto, Wahoo, Zwift, Oura et WHOOP.',
    ],
    sharpitSolution: `SharpIt publie ses ${LANDING_GATE_RULE_COUNT} règles et montre ce qui a pesé dans la décision du matin. Sans abonnement, tu gardes tes données, la proposition du matin et une semaine écrite par le coach tous les 30 jours.`,
    comparisonRows: [
      {
        feature: 'Séance clé manquée',
        sharpit: '« Rattraper ma semaine », tu valides chaque changement (Pro)',
        competitor: 'Plan ajusté proposé, accepté en un geste',
        winner: 'draw',
      },
      {
        feature: 'Lecture du matin',
        sharpit: 'Nuit, VFC, fréquence cardiaque au repos et charge, trois raisons au plus',
        competitor: 'VFC, fréquence cardiaque au repos et sommeil',
        winner: 'draw',
      },
      {
        feature: 'Règles du plan',
        sharpit: `${LANDING_GATE_RULE_COUNT} règles fixes, publiées une par une`,
        competitor: 'Non détaillées sur les pages lues',
        winner: 'draw',
      },
      {
        feature: 'Plateformes',
        sharpit: 'iPhone et iPad, et un carnet web',
        competitor: 'iOS, Android et web',
        winner: 'competitor',
      },
      {
        feature: 'Appareils reliés',
        sharpit: 'Garmin, Apple Santé, Strava, Withings',
        competitor: 'Garmin, Apple Watch, COROS, Suunto, Wahoo, Zwift, Strava, Oura, WHOOP',
        winner: 'competitor',
      },
      {
        feature: 'Sans abonnement',
        sharpit: 'Données, proposition du matin et une semaine tous les 30 jours',
        competitor: 'Essai de 30 jours',
        winner: 'sharpit',
      },
      {
        feature: 'Prix',
        sharpit: '12,99 € par mois ou 99,99 € par an',
        competitor:
          '19 $ par mois ou 139 $ par an aux États-Unis (site Transition, 25 décembre 2026)',
        winner: 'draw',
      },
    ],
    faq: [
      {
        question: 'Transition ou SharpIt pour un premier triathlon ?',
        answer:
          'Les deux préparent un sprint. Transition convient mieux si tu es sur Android ou si tu utilises COROS, Suunto ou Wahoo. SharpIt convient mieux si tu veux comprendre chaque changement et commencer sans abonnement sur iPhone.',
      },
      { question: 'Faut-il une montre avec SharpIt ?', answer: WATCH_ANSWER },
      {
        question: 'Pour qui Transition reste un bon choix ?',
        answer:
          'Pour le triathlète sur Android ou sur le web, ou dont la montre n’est pas une Garmin ou une Apple Watch.',
      },
    ],
  },
  theron: {
    slug: 'theron',
    updatedAt: '2026-12-25',
    name: 'Theron',
    metaTitle: 'Alternative à Theron : un coach triathlon qui te demande ton accord',
    metaDescription:
      'Theron recalcule le plan tout seul après une séance manquée. SharpIt te propose le changement, avec ses raisons, et attend ton accord.',
    h1: 'Alternative à Theron\u00a0: ton plan se recale, et tu gardes le dernier mot',
    tagline: 'Même problème, la séance ratée. Deux réponses différentes.',
    directAnswer: `Theron est un coach triathlon adaptatif, disponible en français, qui recalcule seul la suite quand tu rates une séance et baisse l’intensité quand ta VFC ou ton sommeil sont bas. Il coûte 19,99 $ par mois ou 119,99 $ par an aux États-Unis, après 30 jours d’essai. SharpIt lit les mêmes signaux, mais te propose le changement : trois raisons au plus, un niveau de confiance, ${LANDING_GATE_RULE_COUNT} règles fixes, et rien ne bouge sans ton accord.`,
    honestCompetitorStrengths: [
      'Un plan natation, vélo, course et renforcement, du sprint à la distance complète, enchaînements compris.',
      'L’export des séances vers Apple Watch, Garmin, COROS et Rouvy.',
      'Une app en sept langues, dont le français.',
    ],
    sharpitSolution:
      'SharpIt ne change pas ta semaine à ta place. « Rattraper ma semaine » (Pro) te montre la nouvelle fin de semaine, et tu acceptes ou refuses chaque changement. Le matin, tu peux alléger, augmenter ou garder la séance.',
    comparisonRows: [
      {
        feature: 'Séance manquée',
        sharpit: 'Nouvelle fin de semaine proposée, tu valides (Pro)',
        competitor: 'Suite du plan recalculée automatiquement',
        winner: 'draw',
      },
      {
        feature: 'VFC et sommeil',
        sharpit: 'Proposition d’alléger, d’augmenter ou de garder',
        competitor: 'Intensité baissée quand la récupération est faible',
        winner: 'draw',
      },
      {
        feature: 'Envoi vers la montre',
        sharpit: 'Garmin : course, vélo et natation (Pro)',
        competitor: 'Apple Watch, Garmin, COROS et Rouvy',
        winner: 'competitor',
      },
      {
        feature: 'Langues',
        sharpit: 'Français et anglais',
        competitor: 'Sept langues, dont le français',
        winner: 'competitor',
      },
      {
        feature: 'Sans abonnement',
        sharpit: 'Données, proposition du matin et une semaine tous les 30 jours',
        competitor: 'Essai de 30 jours',
        winner: 'sharpit',
      },
      {
        feature: 'Prix',
        sharpit: '12,99 € par mois ou 99,99 € par an',
        competitor:
          '19,99 $ par mois ou 119,99 $ par an aux États-Unis ; environ 17,99 € par mois en zone euro (site Theron, 25 décembre 2026)',
        winner: 'sharpit',
      },
    ],
    faq: [
      {
        question: 'Theron et SharpIt sont-ils tous les deux en français ?',
        answer:
          'Oui. Theron annonce sept langues dont le français. SharpIt est en français et en anglais, aide comprise en français.',
      },
      {
        question: 'Lequel choisir si je rate souvent des séances ?',
        answer:
          'Theron si tu veux que le plan se refasse seul. SharpIt si tu veux voir le changement et le valider.',
      },
      {
        question: 'Pour qui Theron reste un bon choix ?',
        answer:
          'Pour le triathlète qui s’entraîne avec une Apple Watch ou une COROS et veut y envoyer ses séances.',
      },
    ],
  },
  athletica: {
    slug: 'athletica',
    updatedAt: '2026-12-25',
    name: 'Athletica',
    metaTitle: 'Alternative à Athletica : un coach IA qui propose, tu valides',
    metaDescription:
      'Athletica couvre le triathlon, le vélo, l’aviron et l’HYROX. SharpIt, en français sur iPhone, relie la décision du matin à un changement que tu valides.',
    h1: 'Alternative à Athletica\u00a0: la décision du matin, en français',
    tagline: 'La science de l’entraînement, expliquée et appliquée à ta séance du jour.',
    directAnswer: `Athletica est une plateforme d’entraînement fondée sur la science du sport : triathlon, duathlon, course, vélo, aviron et HYROX, à 19,90 $ par mois ou 189 $ par an. Ses plans s’ajustent à tes performances et à ta récupération, et son coach IA explique sans modifier le plan. SharpIt, en français sur iPhone et iPad, te propose chaque matin de garder, d’alléger ou d’augmenter la séance, puis applique le changement si tu l’acceptes. ${LANDING_GATE_RULE_COUNT} règles fixes vérifient le plan.`,
    honestCompetitorStrengths: [
      'Une méthode expliquée, avec beaucoup de contenu sur la physiologie.',
      'Des sports que SharpIt ne planifie pas : aviron, HYROX, ski de fond.',
      'Web, iOS et Android, avec Garmin, Strava, COROS, Wahoo et Concept2.',
    ],
    sharpitSolution:
      'Avec SharpIt, la conversation peut aller jusqu’au plan : le coach (Pro) propose un changement, les garde-fous le vérifient et tu l’acceptes ou non. Le matin, la proposition arrive avec ses raisons.',
    comparisonRows: [
      {
        feature: 'Rôle du coach IA',
        sharpit: 'Propose des changements de plan, que tu valides (Pro)',
        competitor: 'Explique et suggère, sans modifier le plan',
        winner: 'sharpit',
      },
      {
        feature: 'Ajustement des séances',
        sharpit: 'Proposition du matin et « Rattraper ma semaine » (Pro)',
        competitor: 'Selon tes performances et ta récupération',
        winner: 'draw',
      },
      {
        feature: 'Sports',
        sharpit: 'Triathlon, course, vélo, natation et renforcement',
        competitor: 'Triathlon, duathlon, course, vélo, aviron, HYROX, ski de fond',
        winner: 'competitor',
      },
      {
        feature: 'Langue de l’app',
        sharpit: 'Français et anglais',
        competitor: 'Anglais (fiche App Store)',
        winner: 'sharpit',
      },
      {
        feature: 'Plateformes',
        sharpit: 'iPhone et iPad, et un carnet web',
        competitor: 'Web, iOS et Android',
        winner: 'competitor',
      },
      {
        feature: 'Prix',
        sharpit: '12,99 € par mois ou 99,99 € par an',
        competitor:
          '19,90 $ par mois, 99 $ les six mois ou 189 $ par an (page tarifs, 25 décembre 2026)',
        winner: 'draw',
      },
    ],
    faq: [
      {
        question: 'Le coach IA d’Athletica change-t-il le plan ?',
        answer:
          'Non, sa page le dit : il ne modifie pas automatiquement l’entraînement. Les séances s’ajustent par un autre système. Dans SharpIt, le coach peut proposer un changement, et tu le valides.',
      },
      { question: 'Faut-il une montre avec SharpIt ?', answer: WATCH_ANSWER },
      {
        question: 'Pour qui Athletica reste un bon choix ?',
        answer:
          'Pour l’athlète à l’aise en anglais qui aime la physiologie, ou qui prépare l’aviron ou l’HYROX.',
      },
    ],
  },
  mottiv: {
    slug: 'mottiv',
    updatedAt: '2026-12-25',
    name: 'MOTTIV',
    metaTitle: 'Alternative à MOTTIV : un plan triathlon qui lit ta nuit',
    metaDescription:
      'MOTTIV offre un plan écrit par des coachs, gratuit pour une course. SharpIt lit ta nuit et ta charge chaque matin et te propose d’ajuster la séance.',
    h1: 'Alternative à MOTTIV\u00a0: un plan qui lit ta nuit avant ta séance',
    tagline: 'Un plan de coachs d’un côté, une décision chaque matin de l’autre.',
    directAnswer: `MOTTIV propose des plans de triathlon et de course écrits par des coachs humains, avec une version gratuite pour préparer une course à la fois. Premium, à 19,99 $ par mois ou 179,99 $ par an, ajoute les courses illimitées et la connexion aux montres. SharpIt part de tes mesures : il lit ta nuit et ta charge chaque matin, propose d’ajuster la séance et recale la semaine quand une séance saute. ${LANDING_GATE_RULE_COUNT} règles fixes vérifient chaque séance.`,
    honestCompetitorStrengths: [
      'Un plan personnalisé gratuit pour une course à la fois.',
      'Des séances guidées de renforcement et de mobilité, et des conseils de nutrition.',
      'Des plans écrits par des coachs, pour la course, le triathlon, le duathlon et le swimrun.',
    ],
    sharpitSolution:
      'SharpIt relie tes sources même sans abonnement, et s’en sert chaque matin : garder, alléger ou augmenter la séance. Avec Pro, le plan complet se construit vers ta course et se recale quand tu rates une séance.',
    comparisonRows: [
      {
        feature: 'Plan gratuit',
        sharpit: 'Une semaine écrite par le coach tous les 30 jours',
        competitor: 'Un plan complet pour une course à la fois',
        winner: 'competitor',
      },
      {
        feature: 'Appareils sans abonnement',
        sharpit: 'Garmin, Apple Santé, Strava, Withings',
        competitor: 'Non, la connexion demande Premium',
        winner: 'sharpit',
      },
      {
        feature: 'Lecture de la nuit et de la VFC',
        sharpit: 'Oui, chaque matin',
        competitor: 'Non mentionnée sur les pages lues',
        winner: 'sharpit',
      },
      {
        feature: 'Qui écrit le plan',
        sharpit: 'Un moteur de règles et un coach IA',
        competitor: 'Des coachs humains',
        winner: 'draw',
      },
      {
        feature: 'Plateformes',
        sharpit: 'iPhone et iPad, et un carnet web',
        competitor: 'iOS et Android',
        winner: 'competitor',
      },
      {
        feature: 'Prix',
        sharpit: '12,99 € par mois ou 99,99 € par an',
        competitor:
          'Gratuit, ou Premium à 19,99 $ par mois ou 179,99 $ par an (page tarifs, 25 décembre 2026)',
        winner: 'draw',
      },
    ],
    faq: [
      {
        question: 'MOTTIV est-il vraiment gratuit ?',
        answer:
          'Oui, pour une course à la fois. La connexion aux montres et les courses illimitées demandent Premium.',
      },
      {
        question: 'SharpIt a-t-il un plan gratuit ?',
        answer:
          'Une semaine écrite par le coach tous les 30 jours, en plus de tes données et de la proposition du matin. Le plan complet est dans Pro, à 12,99 € par mois.',
      },
      {
        question: 'Pour qui MOTTIV reste un bon choix ?',
        answer:
          'Pour le débutant qui veut un plan complet sans payer et n’a pas besoin de relier sa montre.',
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
