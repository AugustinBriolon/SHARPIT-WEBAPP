import type { GlossaryTerm } from './seo-glossary';

// The two terms people search most get a full page: the definition first, then the numbers.

export const ENDURANCE_FONDAMENTALE: GlossaryTerm = {
  slug: 'endurance-fondamentale',
  updatedAt: '2027-01-01',
  term: 'Endurance fondamentale',
  metaTitle: 'Endurance fondamentale : calcul, bpm et allure',
  metaDescription:
    'C’est quoi l’endurance fondamentale ? Calcule ton allure et ta fréquence cardiaque, avec les tableaux en min/km et en bpm, et les erreurs à éviter.',
  definition:
    'L’endurance fondamentale est une allure facile, où tu peux parler en courant, qui fait l’essentiel du volume d’une préparation.',
  body: [
    'Elle correspond à peu près à 60 à 70 % de ta VMA, ou à 65 à 75 % de ta fréquence cardiaque maximale.',
    'Courir trop vite les footings faciles est l’erreur la plus fréquente : la fatigue monte sans que l’endurance progresse davantage.',
  ],
  widget: 'easy-pace',
  details: `### L’endurance fondamentale en bpm

Prends 65 à 75 % de ta fréquence cardiaque maximale mesurée. Sans mesure, la formule 208 − 0,7 × âge donne une estimation, souvent fausse de quelques battements.

| FC max | Endurance fondamentale |
| --- | --- |
| 160 bpm | 104 à 120 bpm |
| 170 bpm | 111 à 128 bpm |
| 180 bpm | 117 à 135 bpm |
| 190 bpm | 124 à 143 bpm |
| 200 bpm | 130 à 150 bpm |

Si tu connais ta fréquence au repos, la méthode de Karvonen est plus personnelle : repos + 60 à 70 % de l’écart entre ton repos et ton maximum. Avec 50 au repos et 190 au maximum, cela donne 134 à 148 bpm. Le [calculateur de zones cardiaques](/outils/zones-cardiaques) fait les deux calculs.

### L’endurance fondamentale en min/km

| VMA | Vitesse | Allure |
| --- | --- | --- |
| 10 km/h | 6 à 7 km/h | 10:00 à 8:34 min/km |
| 12 km/h | 7,2 à 8,4 km/h | 8:20 à 7:09 min/km |
| 14 km/h | 8,4 à 9,8 km/h | 7:09 à 6:07 min/km |
| 16 km/h | 9,6 à 11,2 km/h | 6:15 à 5:21 min/km |
| 18 km/h | 10,8 à 12,6 km/h | 5:33 à 4:46 min/km |

À 10 km/h de VMA, le bas de la fourchette est une marche rapide : alterner marche et course est alors une vraie séance d’endurance fondamentale. Tu ne connais pas ta VMA ? Le [calculateur VMA et allures](/outils/calcul-vma-allures) la tire d’un test de 6 minutes.

### Cardio ou allure : lequel suivre ?

Les deux ne tombent pas toujours d’accord, et c’est normal. La chaleur, une côte, la fatigue ou une mauvaise nuit font monter le cœur à allure égale. Ces jours-là, suis le cœur ou la sensation, pas le chrono.

Le test de la parole tranche sans montre : si tu peux dire une phrase entière sans reprendre ton souffle, tu y es. Si tu ne sors que quelques mots, ralentis.

### Ce qu’elle développe

À cette intensité, tu peux accumuler du temps sans accumuler trop de fatigue. C’est ce volume facile qui construit le moteur aérobie et te laisse frais pour les séances dures. Les coureurs d’endurance de haut niveau y passent environ 80 % de leurs séances.`,
  faq: [
    {
      question: 'C’est quoi l’endurance fondamentale en course à pied ?',
      answer:
        'C’est une allure facile que tu pourrais tenir longtemps en parlant, à environ 60 à 70 % de ta VMA. Elle fait la plus grande partie du volume d’un coureur, autour de 80 % des séances.',
    },
    {
      question: 'Comment calculer son endurance fondamentale ?',
      answer:
        'Multiplie ta VMA par 0,6 et par 0,7 : tu obtiens ta fourchette en km/h. Avec 15 km/h de VMA, c’est 9 à 10,5 km/h, soit 6:40 à 5:43 min/km. Au cardio, prends 65 à 75 % de ta fréquence maximale.',
    },
    {
      question: 'À combien de bpm court-on en endurance fondamentale ?',
      answer:
        'Entre 65 et 75 % de ta fréquence maximale : 117 à 135 bpm pour un maximum de 180, 124 à 143 bpm pour 190. Ce sont des repères, ta respiration a le dernier mot.',
    },
    {
      question: 'Endurance fondamentale et zone 2, c’est la même chose ?',
      answer:
        'Presque. La zone 2 dépend de la méthode : 60 à 70 % de la fréquence maximale dans un modèle courant à cinq zones, un peu plus bas que la fourchette large de l’endurance fondamentale. Les deux décrivent un effort facile.',
    },
  ],
  sources: [
    {
      label:
        'Seiler (2010), What is best practice for training intensity and duration distribution in endurance athletes?',
      href: 'https://pubmed.ncbi.nlm.nih.gov/20861519/',
    },
    {
      label: 'Tanaka et al. (2001), Age-predicted maximal heart rate revisited',
      href: 'https://pubmed.ncbi.nlm.nih.gov/11153730/',
    },
  ],
  related: [
    {
      label: 'Endurance fondamentale : tu cours sans doute trop vite',
      href: '/guides/endurance-fondamentale-quelle-allure',
    },
    { label: 'Zone 2', href: '/lexique/zone-2' },
    { label: 'Entraînement polarisé 80/20', href: '/guides/entrainement-polarise-80-20' },
    { label: 'Calcul des zones cardiaques', href: '/outils/zones-cardiaques' },
  ],
};

export const VFC: GlossaryTerm = {
  slug: 'vfc',
  updatedAt: '2027-01-01',
  term: 'VFC',
  metaTitle: 'VFC : valeurs normales en ms et comment lire la tienne',
  metaDescription:
    'VFC de 26, 35 ou 50 ms : est-ce normal ? Valeurs de référence, effet de l’âge, nuit ou matin, Garmin ou Apple Watch, et comment lire ta variabilité cardiaque.',
  definition:
    'La VFC (variabilité de la fréquence cardiaque) mesure les variations de temps entre deux battements du cœur ; elle reflète l’état de récupération de ton système nerveux.',
  body: [
    'Elle se lit le matin ou la nuit, en millisecondes. Sa valeur seule dit peu : ce qui compte, c’est l’écart à ta propre normale.',
    'Chez l’adulte en bonne santé, une mesure courte au repos donne en moyenne 42 ms de RMSSD, avec des moyennes de 19 à 75 ms selon les études.',
  ],
  details: `### Ma VFC est de 26, 35 ou 50 ms : est-ce normal ?

Ces trois valeurs peuvent toutes être normales. Un chiffre isolé ne dit ni si tu es en forme, ni si tu es malade : il faut savoir d’où tu pars.

| Ce que tu vois | Ce que ça peut vouloir dire |
| --- | --- |
| 20 à 30 ms, stable depuis des semaines | Ta normale, surtout après 50 ans |
| 20 à 30 ms, alors que tu es d’habitude à 45 | Un vrai écart : fatigue, alcool, stress, maladie qui commence |
| 50 à 75 ms, stable | Ta normale, plus fréquente chez les jeunes adultes et les sportifs |
| Une valeur très haute, d’un coup | Un écart aussi : pas toujours une bonne nouvelle, à lire avec tes sensations |

### Les valeurs de référence

| Repère | Valeur |
| --- | --- |
| Moyenne d’adultes en bonne santé, mesure courte au repos (RMSSD) | 42 ms |
| Moyennes trouvées d’une étude à l’autre | 19 à 75 ms |
| Effet de l’âge | environ deux fois moins entre 20 et 60 ans, puis stable |

Ces chiffres décrivent des groupes, pas un objectif à atteindre.

### VFC de nuit ou du matin

La nuit, ta montre mesure pendant le sommeil, sans que tu y penses : c’est le plus régulier. Le matin, une mesure au calme prend une à quelques minutes et demande les mêmes conditions chaque jour. Les deux ne donnent pas le même chiffre : choisis une méthode et garde-la.

### Garmin, Apple Watch, Oura, Whoop : des chiffres qui ne se comparent pas

Apple Santé affiche le SDNN. Garmin, Oura et Whoop affichent la RMSSD. Ce sont deux calculs différents sur les mêmes battements. 40 ms sur l’un ne valent pas 40 ms sur l’autre.

Garmin ajoute un [statut de VFC](/guides/vfc-garmin-desequilibree) : ta moyenne sur sept jours, comparée à ta plage de référence.

### Une VFC plus élevée est-elle toujours meilleure ?

Non. Une VFC plus haute que la moyenne des autres ne fait pas de toi un meilleur sportif. Ce qui est utile : une VFC stable autour de ta normale, ou qui monte doucement sur plusieurs mois d’entraînement bien digéré.

### Ce qui fait baisser la VFC

- Une séance dure la veille, ou une semaine plus chargée que d’habitude.
- Une nuit courte ou un coucher tardif.
- L’alcool, même en petite quantité, et un repas tardif.
- Le stress, la chaleur, le début d’une maladie.

Un matin bas après l’une de ces causes n’a rien d’inquiétant. Plusieurs jours bas d’affilée, si : allège ta semaine. Le guide [VFC basse ce matin : je cours ou pas ?](/guides/vfc-basse-le-matin-courir-ou-pas) donne la marche à suivre.

### Comment SharpIt la lit

SharpIt compare ta mesure à tes quatorze derniers jours et à tes variations habituelles : un petit écart pèse peu dans la décision du matin, un écart inhabituel pour toi pèse beaucoup.`,
  faq: [
    {
      question: 'Quelle est une VFC normale ?',
      answer:
        'Il n’y a pas de norme unique. Les études sur des adultes en bonne santé trouvent des moyennes de 19 à 75 ms de RMSSD, autour de 42 ms. Ta normale à toi est la moyenne de tes dernières semaines.',
    },
    {
      question: 'Une VFC de 26 ms est-elle trop basse ?',
      answer:
        'Pas forcément. Si tu es autour de 26 ms depuis des semaines et que tu te sens bien, c’est ta normale. Si tu étais à 40 ms la semaine dernière, c’est une baisse nette : repose-toi et regarde les jours suivants.',
    },
    {
      question: 'Que veut dire VFC en ms ?',
      answer:
        'Ce sont des millisecondes : l’ampleur des variations de temps entre deux battements. À 60 battements par minute, le cœur ne bat pas exactement toutes les 1 000 ms, et la VFC résume ces petits écarts.',
    },
    {
      question: 'Quand s’inquiéter d’une VFC basse ?',
      answer:
        'Une VFC basse n’est pas un diagnostic. Avec des palpitations, un malaise, une douleur dans la poitrine ou un essoufflement inhabituel, arrête le sport et demande un avis médical, quel que soit le chiffre.',
    },
  ],
  sources: [
    {
      label:
        'Nunan et al. (2010), A quantitative systematic review of normal values for short-term heart rate variability in healthy adults',
      href: 'https://pubmed.ncbi.nlm.nih.gov/20663071/',
    },
    {
      label:
        'Umetani et al. (1998), Twenty-four hour time domain heart rate variability and heart rate: relations to age and gender over nine decades',
      href: 'https://pubmed.ncbi.nlm.nih.gov/9502641/',
    },
    {
      label: 'Garmin, manuel de la Forerunner 965 : état de variabilité de la fréquence cardiaque',
      href: 'https://www8.garmin.com/manuals/webhelp/GUID-0221611A-992D-495E-8DED-1DD448F7A066/FR-FR/GUID-9282196F-D969-404D-B678-F48A13D8D0CB.html',
    },
  ],
  related: [
    {
      label: 'VFC basse ce matin : je cours ou pas ?',
      href: '/guides/vfc-basse-le-matin-courir-ou-pas',
    },
    { label: 'VFC déséquilibrée sur Garmin', href: '/guides/vfc-garmin-desequilibree' },
    { label: 'Ta ligne de base personnelle', href: '/aide/methode/ligne-de-base' },
    { label: 'La récupération', href: '/aide/scores/recuperation' },
  ],
};
