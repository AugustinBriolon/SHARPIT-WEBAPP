export type RaceData = {
  slug: string;
  /** Last real edit of this copy, as YYYY-MM-DD: the sitemap and the page show it. Bump it with the copy. */
  updatedAt: string;
  name: string;
  /** Race day, YYYY-MM-DD, as the organiser's page gives it. */
  raceDay: string;
  city: string;
  country: string;
  format: string;
  distances: string;
  course: { swim: string; bike: string; run: string };
  registration: string;
  /** Where the facts above were read, and when: they change, the page says so. */
  source: { label: string; href: string; readOn: string };
  /** Who puts the race on: named in the page's structured data, never spoken for. */
  organizer: { name: string; url: string };
  /** Weeks of specific build before race day, for the preparation calendar. */
  buildWeeks: number;
  metaTitle: string;
  metaDescription: string;
  h1: string;
  tagline: string;
  directAnswer: string;
  blocks: { title: string; body: string }[];
  faq: { question: string; answer: string }[];
  related: { label: string; href: string }[];
};

const READ_ON = '2026-12-09';
const IRONMAN_RACES = 'https://www.ironman.com/races';
const IRONMAN = { name: 'IRONMAN', url: 'https://www.ironman.com' };

// Race facts (date, profile, registration) come only from the organiser's listing, read on
// READ_ON; the preparation advice is general and says so. Nothing here speaks for the organiser.
export const RACES: Record<string, RaceData> = {
  'ironman-france-nice-2027': {
    slug: 'ironman-france-nice-2027',
    updatedAt: READ_ON,
    name: 'IRONMAN France Nice 2027',
    raceDay: '2027-09-12',
    city: 'Nice',
    country: 'France',
    format: 'IRONMAN (distance complète)',
    distances: '3,8 km de natation, 180 km de vélo, 42,2 km de course à pied',
    course: { swim: 'En mer', bike: 'Vallonné', run: 'Plat' },
    registration: 'Complet',
    source: {
      label: 'Page de la course sur ironman.com',
      href: `${IRONMAN_RACES}/im-france`,
      readOn: READ_ON,
    },
    organizer: IRONMAN,
    buildWeeks: 30,
    metaTitle: 'Préparer l’IRONMAN France Nice 2027 : date, parcours, calendrier',
    metaDescription:
      'IRONMAN France Nice le 12 septembre 2027 : natation en mer, vélo vallonné, marathon plat. Les dates clés de ta préparation, semaine par semaine.',
    h1: 'Préparer l’IRONMAN France Nice 2027',
    tagline: 'Le 12 septembre 2027 : 3,8 km en mer, 180 km de vélo vallonné, un marathon plat.',
    directAnswer:
      'L’IRONMAN France a lieu à Nice le 12 septembre 2027, d’après la page de la course sur ironman.com. La natation se fait en mer, le vélo est vallonné et le marathon est plat. Les inscriptions sont complètes. Pour une distance complète, compte une préparation spécifique d’environ 30 semaines : elle commence vers le 14 février 2027, la dernière grosse sortie se place vers le 22 août et l’affûtage commence vers le 29 août.',
    blocks: [
      {
        title: 'Un vélo vallonné : travailler la montée',
        body: 'Sur un parcours vallonné, la gestion de l’effort en côte compte plus que la vitesse sur le plat. Intègre des sorties longues avec du dénivelé et des blocs au seuil en montée, et apprends à rester sous ton seuil dans les premières bosses pour garder des jambes pour le marathon.',
      },
      {
        title: 'Une natation en mer',
        body: 'Nager en mer demande de s’orienter sans ligne au fond, de gérer les vagues et le départ groupé. Prévois des séances en eau libre dès que la saison le permet, en combinaison si tu en portes une le jour J.',
      },
      {
        title: 'Un marathon plat, après 180 km',
        body: 'Le marathon se court sur des jambes fatiguées. Les enchaînements vélo puis course, de plus en plus longs, t’apprennent l’allure que tu peux tenir après le vélo, et la nutrition qui va avec.',
      },
      {
        title: 'Septembre : penser à la chaleur',
        body: 'Une course de fin d’été peut être chaude. Entraîne-toi aussi aux heures chaudes en fin de préparation, et teste ton hydratation et tes apports en sel en conditions réelles.',
      },
    ],
    faq: [
      {
        question: 'Quand commencer à préparer l’IRONMAN France 2027 ?',
        answer:
          'Une préparation spécifique d’environ 30 semaines commence vers le 14 février 2027, si tu as déjà une base d’endurance dans les trois sports. Avec moins de base, commence plus tôt par un bloc de fond.',
      },
      {
        question: 'Les inscriptions sont-elles encore ouvertes ?',
        answer:
          'Le 9 décembre 2026, la page de la course sur ironman.com indiquait des inscriptions complètes. Vérifie sur le site de l’organisateur, qui seul fait foi.',
      },
      {
        question: 'SharpIt peut-il construire ma préparation ?',
        answer:
          'Oui : crée la course dans tes objectifs (Ironman, 12 septembre 2027) et SharpIt construit tes semaines vers elle, les relit chaque matin et les recale quand une séance saute.',
      },
    ],
    related: [
      { label: 'Coach triathlon en ligne', href: '/coach-triathlon' },
      { label: 'Enchaînement (brick)', href: '/lexique/enchainement' },
      { label: 'Affûtage', href: '/lexique/affutage' },
      { label: 'IRONMAN 70.3 Nice 2027', href: '/courses/ironman-70-3-nice-2027' },
    ],
  },
  'ironman-70-3-nice-2027': {
    slug: 'ironman-70-3-nice-2027',
    updatedAt: READ_ON,
    name: 'IRONMAN 70.3 Nice 2027',
    raceDay: '2027-09-12',
    city: 'Nice',
    country: 'France',
    format: 'IRONMAN 70.3 (half)',
    distances: '1,9 km de natation, 90 km de vélo, 21,1 km de course à pied',
    course: { swim: 'En mer', bike: 'Vallonné', run: 'Plat' },
    registration: 'Complet',
    source: {
      label: 'Liste des courses sur ironman.com',
      href: IRONMAN_RACES,
      readOn: READ_ON,
    },
    organizer: IRONMAN,
    buildWeeks: 16,
    metaTitle: 'Préparer l’IRONMAN 70.3 Nice 2027 : date, parcours, calendrier',
    metaDescription:
      'IRONMAN 70.3 Nice le 12 septembre 2027 : natation en mer, vélo vallonné, semi-marathon plat. Les dates clés de ta préparation.',
    h1: 'Préparer l’IRONMAN 70.3 Nice 2027',
    tagline: 'Le 12 septembre 2027 : 1,9 km en mer, 90 km de vélo vallonné, un semi-marathon plat.',
    directAnswer:
      'L’IRONMAN 70.3 Nice a lieu le 12 septembre 2027, le même jour que l’IRONMAN France, d’après la liste des courses sur ironman.com. La natation se fait en mer, le vélo est vallonné et le semi-marathon est plat. Les inscriptions sont complètes. Une préparation spécifique d’environ 16 semaines commence vers le 23 mai 2027, la dernière grosse sortie se place vers le 22 août et l’affûtage commence vers le 29 août.',
    blocks: [
      {
        title: 'Un vélo vallonné sur 90 km',
        body: 'Sur un 70.3 vallonné, les côtes décident de ton semi-marathon. Ajoute du dénivelé à tes sorties longues et des blocs au seuil en montée, en gardant de la réserve dans les premières bosses.',
      },
      {
        title: 'Une natation en mer',
        body: 'Prévois des séances en eau libre pour t’habituer à t’orienter, aux vagues et au départ groupé, dans la tenue du jour J.',
      },
      {
        title: 'Le semi-marathon après le vélo',
        body: 'Les enchaînements vélo puis course t’apprennent l’allure tenable sur jambes fatiguées. Allonge-les progressivement jusqu’à 3 semaines de la course.',
      },
    ],
    faq: [
      {
        question: 'Quand commencer à préparer l’IRONMAN 70.3 Nice 2027 ?',
        answer:
          'Une préparation spécifique d’environ 16 semaines commence vers le 23 mai 2027, si tu as déjà une base d’endurance. Pour un premier 70.3, prévois plus long.',
      },
      {
        question: 'Les inscriptions sont-elles encore ouvertes ?',
        answer:
          'Le 9 décembre 2026, la liste des courses sur ironman.com indiquait des inscriptions complètes. Vérifie sur le site de l’organisateur, qui seul fait foi.',
      },
      {
        question: 'SharpIt peut-il construire ma préparation ?',
        answer:
          'Oui : crée la course dans tes objectifs (70.3, 12 septembre 2027) et SharpIt construit tes semaines vers elle, les relit chaque matin et les recale quand une séance saute.',
      },
    ],
    related: [
      { label: 'Plan triathlon M en 12 semaines', href: '/plans/triathlon-m-12-semaines' },
      { label: 'Coach triathlon en ligne', href: '/coach-triathlon' },
      { label: 'IRONMAN France Nice 2027', href: '/courses/ironman-france-nice-2027' },
    ],
  },
};

export function findRace(slug: string): RaceData | undefined {
  return RACES[slug];
}
