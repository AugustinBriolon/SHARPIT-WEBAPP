import {
  LANDING_GATE_RULE_COUNT,
  LANDING_LINKS,
  LANDING_PRICING,
} from '@sharpit/app/lib/landing/landing-copy';

export const ABOUT_PATH = '/a-propos';
export const ABOUT_PUBLISHER = 'Augustin Briolon';

// Every line repeats a fact the landing, the help or the privacy page already publishes.
export const ABOUT = {
  updatedAt: '2026-12-24',
  metaTitle: 'À propos de SharpIt, le coach d’endurance pour iPhone',
  metaDescription:
    'SharpIt est une application iPhone de coach d’endurance par IA pour le triathlon, la course, le vélo et la natation. Qui l’édite, ce qu’elle fait, ce qu’elle coûte.',
  h1: 'À propos de SharpIt',
  lead: 'SharpIt est une application iPhone de coach d’endurance par IA pour le triathlon, la course, le vélo et la natation. Elle construit ta semaine vers ta course, la relit chaque matin avec ce que ta montre a mesuré et recale le plan quand une séance saute.',
  facts: [
    { label: 'Ce que c’est', value: 'Une application de coach d’endurance par IA' },
    { label: 'Sports', value: 'Triathlon, course, vélo, natation et renforcement' },
    { label: 'Plateforme', value: 'iPhone et iPad, sur l’App Store. Pas d’application Android.' },
    { label: 'Disponibilité', value: 'Version publique sur l’App Store, pas une bêta.' },
    {
      label: 'Langues',
      value:
        'Application en français et en anglais. Site en français, pages principales en anglais.',
    },
    {
      label: 'Sources reliées',
      value: 'Garmin, Strava, Apple Santé, Withings et Google Agenda',
    },
    {
      label: 'Prix',
      value: `${LANDING_PRICING.tiers[0].name} pour tes données, avec une semaine écrite par le coach tous les 30 jours. ${LANDING_PRICING.tiers[1].name} : ${LANDING_PRICING.tiers[1].price}.`,
    },
    {
      label: 'Contrôles du plan',
      value: `${LANDING_GATE_RULE_COUNT} règles fixes vérifient chaque séance avant qu’elle entre dans ton plan.`,
    },
    { label: 'Données', value: 'Sur des serveurs en Europe, jamais dans iCloud.' },
    { label: 'Éditeur', value: `${ABOUT_PUBLISHER}, personne physique` },
    { label: 'Site', value: 'sharpit.app' },
  ],
  sections: [
    {
      title: 'Ce que fait SharpIt',
      body: `Chaque matin, SharpIt lit ta nuit, ta charge récente et ta séance prévue, puis te donne une décision : garder la séance ou l’alléger, avec trois raisons au plus et un niveau de confiance. Quand une séance saute, il propose de réorganiser la fin de ta semaine. Avant d’entrer dans ton plan, chaque séance passe ${LANDING_GATE_RULE_COUNT} règles fixes. Rien ne change sans ton accord.`,
    },
    {
      title: 'Pour qui',
      body: 'Pour le triathlète ou le coureur qui prépare une course avec une semaine chargée, et qui veut savoir pourquoi son plan change. SharpIt est un outil d’aide à l’entraînement, pas un dispositif médical.',
    },
    {
      title: 'À ne pas confondre',
      body: 'D’autres services portent un nom proche : une plateforme de freelances de la construction, une extension de veille, des prestataires informatiques. SharpIt, le coach d’endurance, n’a aucun lien avec eux. Son seul site est sharpit.app et sa seule application est celle de l’App Store.',
    },
  ],
  links: [
    { label: 'SharpIt sur l’App Store', href: LANDING_LINKS.download },
    { label: 'Instagram', href: LANDING_LINKS.instagram },
    { label: 'X', href: LANDING_LINKS.x },
  ],
} as const;
