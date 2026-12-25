import { LANDING_GATE_RULE_COUNT, LANDING_PRICING } from '@sharpit/app/lib/landing/landing-copy';

export type PillarBlock = { title: string; body: string };
export type PillarRow = { topic: string; fixedPlan: string; sharpit: string };
export type PillarLink = { label: string; href: string };

export type PillarData = {
  slug: string;
  /** Last real edit of this copy, as YYYY-MM-DD: the sitemap and the page show it. Bump it with the copy. */
  updatedAt: string;
  /** The sport as the breadcrumb and the share card say it. */
  sport: string;
  /** The footer's words, when the page is not « Coach <sport> ». */
  navLabel?: string;
  metaTitle: string;
  metaDescription: string;
  h1: string;
  tagline: string;
  directAnswer: string;
  calloutText: string;
  blocks: PillarBlock[];
  rows: PillarRow[];
  faq: { question: string; answer: string }[];
  /** Slugs of the guides this sport's readers need next, titles read from the guides themselves. */
  guides?: string[];
  related: PillarLink[];
};

const [FREE, PRO] = LANDING_PRICING.tiers;
const PRICE_ANSWER = `${FREE.name} pour tes données et tes séances, avec une semaine écrite par le coach tous les 30 jours. ${PRO.name} pour le coach et le plan qui se répare : ${PRO.price}, sans engagement.`;
export const WATCH_ANSWER =
  'Non, tu peux saisir tes séances à la main. Avec une montre, elles arrivent seules : Apple Watch (par Apple Santé), Garmin ou Strava. Pour que la proposition du matin lise ta nuit, relie Apple Santé ou Garmin.';

// Every claim describes what ships (landing copy, help centre, Gate). Competitors are not named here:
// the alternatives and comparisons pages carry those claims, with their sources.
export const PILLARS: Record<string, PillarData> = {
  'coach-triathlon': {
    slug: 'coach-triathlon',
    updatedAt: '2026-12-25',
    sport: 'Triathlon',
    metaTitle: 'Coach triathlon en ligne : l’application qui répare ton plan',
    metaDescription:
      'SharpIt est un coach triathlon par IA sur iPhone : un plan natation, vélo, course construit vers ton Sprint, M, 70.3 ou Ironman, relu chaque matin et recalé quand une séance saute.',
    h1: 'Coach triathlon en ligne : un plan qui suit ta vie, pas l’inverse',
    tagline: 'Sprint, M, 70.3 ou Ironman : trois sports, un seul plan, une décision chaque matin.',
    directAnswer: `SharpIt est une application iPhone de coach triathlon par IA. Tu déclares ta course (Sprint, M, 70.3 ou Ironman), tes jours libres et ton matériel. Le coach construit ta semaine de natation, vélo, course et renforcement, avec deux ou trois séances clés. Chaque matin, il relit ta nuit et ta charge, et propose de garder ou d’alléger la séance du jour. Quand une séance saute, il recale la fin de ta semaine. ${LANDING_GATE_RULE_COUNT} règles fixes vérifient chaque séance avant qu’elle entre dans ton plan.`,
    calloutText:
      'Un enchaînement vélo puis course est planifié, affiché et relu comme une seule séance, transition comprise.',
    blocks: [
      {
        title: 'Construit vers ta course',
        body: 'Ta course a une date, un lieu et un format : Sprint, M, 70.3 ou Ironman, avec un objectif de temps si tu veux. Le plan avance vers elle et rien n’est planifié après. Déplacer la date garde le plan construit vers elle.',
      },
      {
        title: 'Trois sports, une seule charge',
        body: 'Natation, vélo et course comptent dans la même charge de la semaine. Deux à trois séances intenses au plus, espacées de 24 h, et deux séances de renforcement pour protéger tes tendons. Seuls les sports que tu pratiques entrent dans le plan.',
      },
      {
        title: 'Les enchaînements traités comme une séance',
        body: 'Un brick vélo puis course est une seule entrée du plan, avec ses deux parties et la transition. Une fois fait, tu notes ton effort une seule fois pour l’ensemble.',
      },
      {
        title: 'Le plan se répare quand la vie s’en mêle',
        body: 'Une séance clé manquée dans les sept derniers jours affiche « Rattraper ma semaine ». Le coach propose de réorganiser la fin de ta semaine, les garde-fous vérifient, et tu valides ou refuses chaque changement.',
      },
    ],
    rows: [
      {
        topic: 'Séance ratée',
        fixedPlan: 'À toi de décaler, souvent en doublant le lendemain',
        sharpit: 'La fin de la semaine est recalée, séances clés gardées',
      },
      {
        topic: 'Mauvaise nuit',
        fixedPlan: 'La séance prévue reste la même',
        sharpit: 'Proposition du matin : alléger ou garder la séance',
      },
      {
        topic: 'Brick vélo puis course',
        fixedPlan: 'Deux séances séparées',
        sharpit: 'Une seule séance, transition comprise',
      },
      {
        topic: 'Sécurité du plan',
        fixedPlan: 'Écrit une fois',
        sharpit: `${LANDING_GATE_RULE_COUNT} règles fixes vérifient chaque séance`,
      },
      {
        topic: 'Ton dernier mot',
        fixedPlan: 'Tu suis ou tu abandonnes',
        sharpit: 'Rien ne change sans ton accord',
      },
    ],
    faq: [
      {
        question: 'Quels formats de triathlon SharpIt prépare-t-il ?',
        answer:
          'Sprint, M (olympique), 70.3 et Ironman. Tu crées ta course dans tes objectifs avec sa date, son lieu et son format, et tu peux y ajouter un objectif de temps.',
      },
      { question: 'Faut-il une montre ?', answer: WATCH_ANSWER },
      {
        question: 'SharpIt remplace-t-il un coach triathlon humain ?',
        answer:
          'SharpIt planifie et ajuste à partir de tes données, et te laisse le dernier mot. Un coach humain peut travailler à côté : rien ne change sans ton accord.',
      },
      { question: 'Combien ça coûte ?', answer: PRICE_ANSWER },
    ],
    guides: [
      'triathlon-debutant-par-ou-commencer',
      'enchainement-velo-course-a-pied-triathlon',
      'affutage-avant-un-triathlon',
      'entrainement-polarise-80-20',
      'seances-home-trainer-velo',
      'sommeil-et-performance-sportive',
      'surentrainement-signes-et-symptomes',
    ],
    related: [
      {
        label: 'Les meilleures applications de coach triathlon par IA',
        href: '/comparatifs/meilleures-applications-coach-triathlon-ia',
      },
      { label: 'Préparer l’IRONMAN France Nice 2027', href: '/courses/ironman-france-nice-2027' },
      { label: 'Alternative à TriDot', href: '/alternatives/tridot' },
      { label: 'Alternative à TrainingPeaks', href: '/alternatives/trainingpeaks' },
      { label: 'Les enchaînements dans SharpIt', href: '/aide/plan/enchainements' },
      { label: 'Les séances clés', href: '/aide/plan/seances-cles' },
      { label: 'Les garde-fous du plan', href: '/aide/plan/garde-fous' },
      { label: 'Faire ou alléger ta séance du jour', href: '/decision-du-matin' },
      {
        label: 'Rattraper une séance ratée sans se blesser',
        href: '/guides/rattraper-seance-course-a-pied-sans-se-blesser',
      },
    ],
  },
  'coach-running': {
    slug: 'coach-running',
    updatedAt: '2026-12-25',
    sport: 'Course à pied',
    metaTitle: 'Coach running en ligne : un plan de course qui s’adapte',
    metaDescription:
      'SharpIt est un coach running par IA sur iPhone : un plan vers ton 10 km, semi ou marathon, relu chaque matin avec ta montre et recalé quand tu rates une séance.',
    h1: 'Coach running en ligne : ton plan de course relu chaque matin',
    tagline:
      'Du 10 km au marathon, un plan qui tient compte de ta nuit, de ta charge et de ton agenda.',
    directAnswer: `SharpIt est une application iPhone de coach running par IA. Tu fixes ta course et ton objectif de temps, le coach construit ta semaine avec deux ou trois séances clés : fractionné, seuil ou sortie longue. Chaque matin, il lit ta nuit, ta charge récente et ta séance prévue, puis te propose de la garder ou de l’alléger, avec trois raisons au plus. Si tu rates une séance, il recale la fin de ta semaine sans doubler le lendemain. ${LANDING_GATE_RULE_COUNT} règles fixes vérifient chaque séance.`,
    calloutText:
      'Rater un footing facile ne change presque rien. Rater une séance clé, si : SharpIt concentre son attention sur elles.',
    blocks: [
      {
        title: 'Deux ou trois séances clés par semaine',
        body: 'La course, les séances dures, la sortie longue sont marquées « Clé ». Les autres sont du bonus : rate-les, le plan tient.',
      },
      {
        title: 'Une décision chaque matin',
        body: 'Dès que ta nuit est lue, SharpIt peut proposer d’ajuster la séance du jour. Il montre ce qui change, pourquoi, et le plan d’origine à côté. La prudence gagne quand un signal la demande.',
      },
      {
        title: 'Comparé à toi, pas à une moyenne',
        body: 'Tes mesures du matin sont comparées à tes quatorze derniers jours. Un écart de moins de 5 % est du bruit ; au-delà, il est lu et porté jusqu’à la décision du jour.',
      },
      {
        title: 'Une progression sans blessure',
        body: 'Charge de la semaine tenable, séances intenses espacées de 24 h, zone en reprise remontée par paliers : les garde-fous refusent une séance trop dure pour ta semaine.',
      },
    ],
    rows: [
      {
        topic: 'Séance ratée',
        fixedPlan: 'Kilomètres à rattraper',
        sharpit: 'Semaine recalée, rien à rattraper par orgueil',
      },
      {
        topic: 'Fatigue du matin',
        fixedPlan: 'Invisible pour le plan',
        sharpit: 'Lue sur ta nuit et ton check-in',
      },
      {
        topic: 'Allures',
        fixedPlan: 'Fixées au départ',
        sharpit: 'Relues avec ce que ta montre mesure',
      },
      {
        topic: 'Explication',
        fixedPlan: 'Aucune',
        sharpit: 'Trois raisons au plus et un niveau de confiance',
      },
    ],
    faq: [
      {
        question: 'Pour quelles distances ?',
        answer:
          'Pour toute course que tu crées dans tes objectifs, avec sa date et un objectif de temps si tu veux : 10 km, semi-marathon, marathon ou trail.',
      },
      { question: 'Faut-il une montre ?', answer: WATCH_ANSWER },
      {
        question: 'Pourquoi pas un plan fait avec ChatGPT ?',
        answer: `Un plan écrit une fois ne voit ni ta nuit ni ta séance ratée. SharpIt relit ta semaine chaque matin avec ce que ta montre a mesuré, et ${LANDING_GATE_RULE_COUNT} règles fixes vérifient chaque séance avant qu’elle entre dans ton plan.`,
      },
      { question: 'Combien ça coûte ?', answer: PRICE_ANSWER },
    ],
    guides: [
      'endurance-fondamentale-quelle-allure',
      'fractionne-course-a-pied-seances-types',
      'sortie-longue-course-a-pied',
      'allure-marathon-comment-la-calculer',
      'combien-de-seances-par-semaine-semi-marathon',
      'que-manger-avant-un-marathon',
      'recuperation-apres-un-marathon',
      'courir-avec-des-courbatures',
      'reprendre-la-course-a-pied-apres-une-blessure',
      'courir-a-jeun',
      'vfc-basse-le-matin-courir-ou-pas',
      'frequence-cardiaque-au-repos-elevee',
    ],
    related: [
      {
        label: 'Les meilleures applications de plan d’entraînement running',
        href: '/comparatifs/meilleures-applications-plan-entrainement-running',
      },
      { label: 'Alternative à Runna', href: '/alternatives/runna' },
      { label: 'Alternative à Campus Coach', href: '/alternatives/campus-coach' },
      {
        label: 'Rattraper une séance ratée sans se blesser',
        href: '/guides/rattraper-seance-course-a-pied-sans-se-blesser',
      },
      {
        label: 'Statut Garmin « Non productif » : que faire ?',
        href: '/guides/statut-garmin-non-productif-que-faire',
      },
    ],
  },
  'coach-velo': {
    slug: 'coach-velo',
    updatedAt: '2026-12-25',
    sport: 'Vélo',
    metaTitle: 'Coach vélo en ligne : un plan cyclisme qui s’adapte',
    metaDescription:
      'SharpIt est un coach vélo par IA sur iPhone : un plan vers ta cyclosportive ou ton triathlon, relu chaque matin avec tes mesures et recalé quand une sortie saute.',
    h1: 'Coach vélo en ligne : un plan cyclisme qui suit ta semaine',
    tagline:
      'Sorties longues, seuil, home trainer : un plan qui sait ce que ta nuit et ton agenda permettent.',
    directAnswer: `SharpIt est une application iPhone de coach vélo par IA. Le coach construit ta semaine vers ton objectif avec tes jours libres et ton matériel, et marque deux ou trois séances clés comme le seuil ou la sortie longue. Tes sorties arrivent par Garmin, Strava ou Apple Santé et sont rapprochées du plan. Chaque matin, il propose de garder ou d’alléger la séance du jour selon ta nuit et ta charge, et recale la semaine quand une sortie saute. ${LANDING_GATE_RULE_COUNT} règles fixes vérifient chaque séance.`,
    calloutText:
      'Les sorties home trainer enregistrées sur Strava arrivent comme les autres et comptent dans ta charge.',
    blocks: [
      {
        title: 'Tes sorties rapprochées du plan',
        body: 'Chaque sortie faite est reliée à la séance prévue. Sa page montre la carte, les courbes, la conformité au plan et l’analyse de la séance.',
      },
      {
        title: 'Ta courbe de puissance et tes records',
        body: 'Tes meilleurs efforts sont gardés par catégorie, avec leur âge. En lecture experte, ta courbe de puissance se lit durée par durée.',
      },
      {
        title: 'Une semaine qui respecte ton agenda',
        body: 'Le plan suit les jours et les horaires que tu as déclarés, garde les jours courts pour les séances courtes, et évite les conflits avec ton agenda Google ou Apple.',
      },
      {
        title: 'Sans seuils connus, il te demande',
        body: 'Tant que tes seuils ne sont pas connus, une séance qui en dépend attend ta confirmation au lieu d’être placée à l’aveugle.',
      },
    ],
    rows: [
      {
        topic: 'Sortie annulée',
        fixedPlan: 'Perdue ou doublée',
        sharpit: 'Semaine recalée, séances clés gardées',
      },
      {
        topic: 'Charge',
        fixedPlan: 'Estimée au départ',
        sharpit: 'Relue avec tes sorties réelles',
      },
      {
        topic: 'Agenda',
        fixedPlan: 'Ignoré',
        sharpit: 'Jours, horaires et conflits pris en compte',
      },
    ],
    faq: [
      {
        question: 'SharpIt lit-il mes sorties Zwift ?',
        answer:
          'Oui, quand elles arrivent sur Strava : la sortie est importée comme les autres et compte dans ta charge.',
      },
      { question: 'Faut-il un capteur de puissance ?', answer: WATCH_ANSWER },
      { question: 'Combien ça coûte ?', answer: PRICE_ANSWER },
    ],
    guides: [
      'seances-home-trainer-velo',
      'entrainement-polarise-80-20',
      'enchainement-velo-course-a-pied-triathlon',
      'frequence-cardiaque-au-repos-elevee',
      'sommeil-et-performance-sportive',
    ],
    related: [
      { label: 'Coach triathlon en ligne', href: '/coach-triathlon' },
      { label: 'Relire une séance', href: '/aide/activite/relire-une-seance' },
      { label: 'Tes records', href: '/aide/activite/records' },
      { label: 'Connecter Strava', href: '/aide/sources/strava' },
    ],
  },
  'decision-du-matin': {
    slug: 'decision-du-matin',
    updatedAt: '2026-12-25',
    sport: 'Séance du jour',
    navLabel: 'Séance du jour',
    metaTitle: 'Faire ou alléger ta séance du jour : la décision du matin',
    metaDescription:
      'Nuit courte, VFC basse, jambes lourdes : comment décider chaque matin de faire, alléger ou augmenter la séance prévue, et comment SharpIt te le propose.',
    h1: 'Faire ou alléger ta séance du jour\u00a0? La décision, chaque matin',
    tagline: 'Ta nuit, ta VFC et ta charge, lues face à ta propre normale avant de t’entraîner.',
    directAnswer:
      'Pour décider le matin, compare ta nuit, ta VFC et ta fréquence cardiaque au repos à ta propre normale, puis regarde ta charge récente. Tout est dans ta normale : fais la séance. Un signal est en retrait : garde l’intensité et fais moins de travail. Tu n’as pas récupéré, ou ta VFC est basse depuis plusieurs jours : enlève le travail dur. SharpIt fait cette lecture chaque matin sur iPhone et iPad, sans abonnement, et te propose d’alléger, d’augmenter ou de garder la séance. Rien ne change sans ton accord.',
    calloutText: `Trois raisons au plus et un niveau de confiance. Pour augmenter une séance, la proposition doit aussi passer les ${LANDING_GATE_RULE_COUNT} règles fixes du plan.`,
    blocks: [
      {
        title: 'Ce qui est lu avant de décider',
        body: 'Ton état physique et les zones que tu as déclarées, ta fatigue, ta forme du jour, les conditions extérieures et ta progression. Tes mesures du matin sont comparées à tes quatorze derniers jours, jamais à une moyenne. Quand deux lectures se contredisent, la plus prudente l’emporte.',
      },
      {
        title: 'Quand la séance s’allège',
        body: 'Un signal est en retrait : une séance dure garde son intensité, avec environ 40 % de travail en moins. Tu n’as pas récupéré, ou ta VFC est basse depuis plusieurs jours : le travail dur sort de la séance, plus courte d’un quart.',
      },
      {
        title: 'Quand la séance augmente',
        body: 'Tout doit être dans ton repère, et ta dernière séance dure doit avoir au moins deux jours. Des blocs au tempo entrent alors dans ta sortie facile, sans l’allonger. Sans ta VFC des dernières semaines, rien n’est ajouté.',
      },
      {
        title: 'Quand rien ne bouge',
        body: 'Si la différence est trop petite pour compter, SharpIt ne propose rien. Une course n’est jamais modifiée. Quand les données manquent, le verdict est dit incertain. La décision sort de règles fixes : deux matins identiques donnent la même.',
      },
    ],
    rows: [
      {
        topic: 'Un signal en retrait',
        fixedPlan: 'La séance prévue reste la même',
        sharpit: 'Intensité gardée, environ 40 % de travail en moins',
      },
      {
        topic: 'VFC basse depuis plusieurs jours',
        fixedPlan: 'À toi de l’interpréter',
        sharpit: 'Le travail dur sort, séance plus courte d’un quart',
      },
      {
        topic: 'Tout est dans ta normale',
        fixedPlan: 'La séance prévue reste la même',
        sharpit: 'Séance gardée, ou quelques blocs au tempo dans une sortie facile',
      },
      {
        topic: 'Les raisons',
        fixedPlan: 'Aucune : le plan ne lit pas ta nuit',
        sharpit: 'Trois au plus, avec un niveau de confiance',
      },
      {
        topic: 'Ton dernier mot',
        fixedPlan: 'Tu suis ou tu improvises',
        sharpit: 'Alléger, augmenter ou garder le plan',
      },
    ],
    faq: [
      {
        question: 'Ma VFC est basse ce matin, je fais ma séance ?',
        answer:
          'Une seule valeur basse dit peu : SharpIt traite un écart de moins de 5 % comme du bruit. Si elle reste basse plusieurs jours, ou si ta nuit et ta fréquence cardiaque au repos vont dans le même sens, remplace le travail dur par du facile. Une douleur ou une maladie demande un avis médical : SharpIt est un outil d’entraînement, pas un dispositif médical.',
      },
      {
        question: 'J’ai mal dormi, faut-il annuler la séance ?',
        answer:
          'Pas forcément. Une nuit courte seule amène plutôt à réduire le travail qu’à tout annuler. Une séance facile peut souvent rester, une séance dure se raccourcit ou se décale.',
      },
      {
        question: 'La proposition du matin est-elle gratuite ?',
        answer: `Oui, elle est calculée sur tes données sans abonnement. ${PRICE_ANSWER}`,
      },
      { question: 'Faut-il une montre ?', answer: WATCH_ANSWER },
      {
        question: 'Et si je ne suis pas d’accord ?',
        answer:
          'Touche « Garder le plan » : rien ne change. Ta réponse est gardée avec le conseil et ce qui a suivi.',
      },
    ],
    guides: [
      'vfc-basse-le-matin-courir-ou-pas',
      'courir-avec-des-courbatures',
      'frequence-cardiaque-au-repos-elevee',
      'sommeil-et-performance-sportive',
      'surentrainement-signes-et-symptomes',
    ],
    related: [
      { label: 'La proposition du matin dans l’app', href: '/aide/plan/proposition-du-matin' },
      { label: 'Comment le verdict du jour est décidé', href: '/aide/methode/verdict-du-jour' },
      { label: 'Les vingt garde-fous du plan', href: '/aide/plan/garde-fous' },
      { label: 'VFC : définition et repères', href: '/lexique/vfc' },
      {
        label: 'Les applications de coach triathlon comparées',
        href: '/comparatifs/meilleures-applications-coach-triathlon-ia',
      },
      { label: 'Coach triathlon en ligne', href: '/coach-triathlon' },
    ],
  },
};

export function findPillar(slug: string): PillarData | undefined {
  return PILLARS[slug];
}
