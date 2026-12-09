import { ABOUT_PATH, ABOUT_PUBLISHER } from '@/content/about';

export const AUTHOR_PATH = '/a-propos/auteur';

// Only what is true today: no diploma, race result or biography the founder has not given.
export const AUTHOR = {
  updatedAt: '2026-12-09',
  metaTitle: `${ABOUT_PUBLISHER}, auteur des guides SharpIt`,
  metaDescription: `${ABOUT_PUBLISHER} fonde, développe et édite SharpIt. Qui écrit les guides d’entraînement du site, avec quelles sources, et comment signaler une erreur.`,
  h1: ABOUT_PUBLISHER,
  lead: `Fondateur et développeur de SharpIt. J’écris les guides, plans et outils de sharpit.app à partir des études publiées, et je les tiens à jour.`,
  facts: [
    { label: 'Rôle', value: 'Fondateur, développeur et éditeur de SharpIt' },
    { label: 'Ce que j’écris', value: 'Les guides, les plans, les outils et le lexique du site' },
    {
      label: 'Sources',
      value: 'Chaque guide cite ses sources, en priorité des études indexées sur PubMed',
    },
    {
      label: 'Mises à jour',
      value: 'La date de la dernière modification figure sous chaque titre',
    },
  ],
  sections: [
    {
      title: 'Comment les guides sont écrits',
      body: 'Chaque guide part d’une question que se posent les coureurs, cyclistes et triathlètes. La réponse courte vient en premier, puis le détail, puis les sources. Les repères chiffrés (allures, durées, quantités) sont des fourchettes générales tirées de ces sources ; SharpIt les ajuste ensuite à tes propres données.',
    },
    {
      title: 'Ce que les guides ne sont pas',
      body: 'Ce sont des repères d’entraînement pour des sportifs en bonne santé, pas un avis médical. Une douleur, une blessure ou un symptôme qui dure relève d’un médecin ou d’un kinésithérapeute.',
    },
    {
      title: 'Signaler une erreur',
      body: 'Une erreur, une source datée ou une question que les guides ne couvrent pas ? Écris-moi depuis la page Contact de l’aide : chaque correction met à jour la date du guide.',
    },
  ],
  linksTitle: 'À lire aussi',
  links: [
    { label: 'À propos de SharpIt', href: ABOUT_PATH },
    { label: 'Tous les guides', href: '/guides' },
  ],
} as const;
