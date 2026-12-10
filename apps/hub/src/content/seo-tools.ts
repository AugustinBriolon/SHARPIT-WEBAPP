export type ToolData = {
  slug: string;
  /** Last real edit of this copy, as YYYY-MM-DD: the sitemap and the page show it. Bump it with the copy. */
  updatedAt: string;
  widget: 'vma' | 'hr-zones';
  metaTitle: string;
  metaDescription: string;
  h1: string;
  tagline: string;
  directAnswer: string;
  blocks: { title: string; body: string }[];
  faq: { question: string; answer: string }[];
  sources: { label: string; href: string }[];
};

// Formulas and percentages are the classic coaching ones; each page says they are estimates.
export const TOOLS: Record<string, ToolData> = {
  'calcul-vma-allures': {
    slug: 'calcul-vma-allures',
    updatedAt: '2026-12-10',
    widget: 'vma',
    metaTitle: 'Calcul VMA et allures d’entraînement : calculateur gratuit',
    metaDescription:
      'Entre ta VMA ou ton test de 6 minutes : tes allures d’endurance, marathon, semi, seuil, 5 km et VMA en min/km, et tes temps de passage sur piste, de 200 à 2 000 m.',
    h1: 'Calcul VMA et allures d’entraînement',
    tagline:
      'Ta VMA, ou la distance de ton test de 6 minutes : tes allures en min/km et tes temps de passage sur piste, calcul détaillé.',
    directAnswer:
      'La VMA (vitesse maximale aérobie) est la vitesse à laquelle tu atteins ta consommation maximale d’oxygène. Le test de 6 minutes l’estime simplement : la distance courue en mètres divisée par 100 donne ta VMA en km/h (1 650 m donnent 16,5 km/h). Tes allures d’entraînement en découlent : l’endurance fondamentale se court entre 60 et 70 % de VMA, l’allure marathon vers 75 à 80 %, le seuil vers 85 à 90 %.',
    blocks: [
      {
        title: 'Comment faire le test de 6 minutes',
        body: 'Après 20 minutes d’échauffement, cours 6 minutes à l’allure la plus rapide que tu peux tenir de façon régulière, sur piste ou sur un parcours plat mesuré. Note la distance. Pars prudemment : un départ trop rapide fausse le résultat.',
      },
      {
        title: 'Pourquoi des fourchettes',
        body: 'Les pourcentages varient selon les méthodes et selon les coureurs : deux athlètes de même VMA n’ont pas la même endurance. Prends le bas de la fourchette les jours de fatigue, et laisse ta fréquence cardiaque confirmer l’allure.',
      },
      {
        title: 'Quand refaire le test',
        body: 'Toutes les 6 à 8 semaines en période de préparation, ou après une coupure. Une VMA qui monte rend tes allures plus rapides : mets-les à jour.',
      },
    ],
    faq: [
      {
        question: 'Quelle est une bonne VMA ?',
        answer:
          'Elle dépend de l’âge, du sexe et de l’entraînement. Ce qui compte pour toi, c’est son évolution d’un test à l’autre, et les allures justes qu’elle te donne.',
      },
      {
        question: 'À quelle allure courir l’endurance fondamentale ?',
        answer:
          'Entre 60 et 70 % de ta VMA : assez lent pour parler en courant. C’est l’essentiel du volume d’une préparation.',
      },
      {
        question: 'VMA et VO2max, c’est la même chose ?',
        answer:
          'Non. La VO2max est un débit d’oxygène, la VMA est la vitesse de course qui l’atteint. La VMA est plus utile pour régler tes allures.',
      },
    ],
    sources: [
      {
        label: 'Billat & Koralsztein (1996), Significance of the velocity at VO2max',
        href: 'https://pubmed.ncbi.nlm.nih.gov/8857705/',
      },
    ],
  },
  'zones-cardiaques': {
    slug: 'zones-cardiaques',
    updatedAt: '2026-12-10',
    widget: 'hr-zones',
    metaTitle: 'Calcul des zones cardiaques : FC max, Karvonen ou FC seuil',
    metaDescription:
      'Tes 5 zones cardiaques en battements par minute, selon trois méthodes : % de FC max, réserve cardiaque (Karvonen) ou FC seuil. Calcul détaillé, mêmes bornes que l’app SharpIt.',
    h1: 'Calcul des zones cardiaques',
    tagline:
      'Trois méthodes, celles de l’app SharpIt : % de FC max, réserve cardiaque ou FC seuil. Tes cinq zones en battements par minute.',
    directAnswer:
      'La méthode de Karvonen calcule tes zones à partir de ta réserve cardiaque : FC max moins FC de repos. Chaque zone ajoute un pourcentage de cette réserve à ta FC de repos. Par exemple, avec 180 de FC max et 50 au repos, la zone 2 (60 à 70 %) va de 128 à 141 battements par minute. Sans FC max mesurée, la formule de Tanaka l’estime : 208 moins 0,7 fois ton âge.',
    blocks: [
      {
        title: 'Pourquoi la FC de repos compte',
        body: 'Deux coureurs de même FC max mais de FC de repos différentes n’ont pas les mêmes zones. Karvonen en tient compte, contrairement à un simple pourcentage de FC max.',
      },
      {
        title: 'Mesurer plutôt qu’estimer',
        body: 'La formule de l’âge se trompe souvent de 10 battements ou plus. La FC max la plus haute vue en fin de course ou de test d’effort est plus juste. La FC de repos se lit le matin, au calme, avant de te lever.',
      },
      {
        title: 'Les zones dans une semaine',
        body: 'L’essentiel du volume en zones 1 et 2, quelques séances en zones 4 et 5. Les zones 3 trop fréquentes fatiguent sans faire progresser autant.',
      },
    ],
    faq: [
      {
        question: 'Quelle est la zone 2 en course à pied ?',
        answer:
          'Entre 60 et 70 % de ta réserve cardiaque avec Karvonen : l’endurance fondamentale, à une allure où tu peux parler.',
      },
      {
        question: 'Ma montre donne d’autres zones, laquelle croire ?',
        answer:
          'Les montres utilisent souvent un pourcentage de FC max ou de FC seuil : choisis la même méthode ici pour comparer. Garde ensuite une seule méthode et tiens-t’y : la cohérence compte plus que la formule.',
      },
      {
        question: 'Comment trouver ma FC max ?',
        answer:
          'La plus haute valeur relevée en fin d’effort maximal (fin de 5 km, côte répétée), plutôt qu’une formule. À faire en bonne santé uniquement.',
      },
    ],
    sources: [
      {
        label: 'Tanaka, Monahan & Seals (2001), Age-predicted maximal heart rate revisited',
        href: 'https://pubmed.ncbi.nlm.nih.gov/11153730/',
      },
      {
        label: 'Karvonen, Kentala & Mustala (1957), The effects of training on heart rate',
        href: 'https://pubmed.ncbi.nlm.nih.gov/13470504/',
      },
      {
        label: 'Joe Friel, Quick guide to setting zones (test de FC seuil de 30 minutes)',
        href: 'https://www.trainingpeaks.com/blog/joe-friel-s-quick-guide-to-setting-zones/',
      },
    ],
  },
};

export function findTool(slug: string): ToolData | undefined {
  return TOOLS[slug];
}
