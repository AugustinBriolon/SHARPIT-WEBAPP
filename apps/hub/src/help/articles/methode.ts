import type { HelpCategory } from '../types';

export const METHODE: HelpCategory = {
  slug: 'methode',
  updatedAt: '2026-12-25',
  title: 'La méthode',
  description:
    'Comment SharpIt passe de tes mesures à une décision, et ce qu’il fait quand il doute.',
  icon: 'method',
  articles: [
    {
      slug: 'les-cinq-temps',
      title: 'Les cinq temps, du capteur à ta séance',
      summary:
        'Observer, comparer, arbitrer, programmer, réparer. Chaque matin, SharpIt refait ce chemin dans cet ordre.',
      body: `
### 1. Observer

Séances, charge, mesures du matin, agenda : chaque donnée entre avec sa source et son heure, et n’est jamais réécrite. Quand deux appareils mesurent la même chose, tu choisis lequel fait foi (voir [la source principale](/aide/sources/source-principale)).

### 2. Comparer

Tes mesures du matin sont lues contre [ta propre ligne de base](/aide/methode/ligne-de-base), pas contre une moyenne de population.

### 3. Arbitrer

Cinq lectures sont arbitrées en [une seule décision](/aide/methode/verdict-du-jour). En cas de conflit, la prudence l’emporte. Elles partagent certaines mesures : ta variabilité cardiaque, par exemple, compte dans la forme du jour, dans la fatigue et dans la progression.

### 4. Programmer

Le coach propose tes séances selon ton objectif, tes jours libres et ton matériel. Chaque proposition passe [vingt contrôles](/aide/plan/garde-fous) avant de t’être montrée.

### 5. Réparer

Ta forme baisse, une séance saute : SharpIt propose d’ajuster. Tu acceptes, tu ajustes ou tu gardes ton plan. Rien ne change sans ton accord.
`,
    },
    {
      slug: 'ligne-de-base',
      title: 'Ta ligne de base personnelle',
      summary:
        'Tes mesures du matin sont comparées à tes quatorze derniers jours. Un petit écart pèse peu, un écart inhabituel pour toi pèse lourd.',
      body: `
Une variabilité cardiaque de 45 ms ne dit rien seule : elle est haute pour certains, basse pour d’autres. SharpIt la lit donc contre **ta** normale.

### Comment elle se calcule

- **Fenêtre glissante de 14 jours** : chaque matin, la ligne de base avance d’un jour.
- **Lu à ta mesure** : l’écart du jour est comparé à tes variations habituelles. Le même −8 % compte plus chez quelqu’un de très régulier.
- **Sans palier** : un petit écart déplace un peu le score, un grand le déplace beaucoup.

### Quand elle devient fiable

Elle est exploitable après **7 jours** de mesures et mûre après **28 jours**. Avant, SharpIt te dit que ses lectures sont fragiles (voir [le niveau de confiance](/aide/methode/niveau-de-confiance)).
`,
    },
    {
      slug: 'verdict-du-jour',
      title: 'Comment le verdict du jour est décidé',
      summary:
        'Cinq lectures sont arbitrées en une décision, avec trois raisons au plus. À situation égale, décision égale : l’arbitrage est déterministe.',
      body: `
### Les cinq lectures

État physique, fatigue, forme du jour, conditions extérieures et progression sont lues chacune de leur côté.

### L’ordre de priorité

Quand elles ne disent pas la même chose, la plus prudente l’emporte, dans cet ordre :

1. État physique
2. Fatigue
3. Forme du jour
4. Conditions
5. Progression

Une progression qui dit « pousser » ne passe jamais devant une fatigue qui dit « prudence ».

### Ce que tu lis le matin

- **Le verdict** : la posture du jour (protéger, tenir ou pousser), ou incertain quand les données manquent.
- **Le facteur limitant** : la lecture qui a décidé.
- **Les preuves**, rangées par importance, trois au plus.
- **Le niveau de confiance** (voir [cet article](/aide/methode/niveau-de-confiance)).

### Déterministe

La décision n’est pas prise par un modèle de langage : elle sort de règles fixes. Deux matins identiques donnent la même décision.
`,
    },
    {
      slug: 'niveau-de-confiance',
      title: 'Le niveau de confiance',
      summary:
        'Chaque verdict porte une confiance de 0 à 1 : elle dit si les mesures sont là et vont dans le même sens, pas la probabilité que le conseil soit juste. Trop basse, SharpIt retire les prescriptions du coach.',
      body: `
La confiance compte les mesures disponibles, l’âge de ta ligne de base et l’accord entre les lectures. **Ce n’est pas une probabilité** : 0,80 ne veut pas dire que le conseil est juste huit fois sur dix.

| Confiance | Seuil | Ce que fait SharpIt |
| --- | --- | --- |
| Élevée | 0,75 et plus | Conseil complet |
| Moyenne | 0,60 et plus | Conseil, avec prudence |
| Faible | Au-dessus de 0 et sous 0,60 | Pas de prescription coach : les séances proposées sont retirées par les [garde-fous](/aide/plan/garde-fous) |
| Insuffisante | 0 (ou décision absente) | Pas de conseil, pas de prescription |

Le verdict et les lectures restent visibles pour que tu comprennes l’état du jour. Ce qui est bloqué, c’est le passage à une séance **écrite par le coach** tant que la confiance n’est pas au moins moyenne.

### Ce qui fait baisser la confiance

Une mesure du matin absente, une ligne de base encore jeune, une montre non synchronisée, des lectures qui se contredisent.

### Comment la faire monter

Porte ta montre la nuit, laisse la synchronisation se faire, et fais ton check-in du matin : ton ressenti compte dans la [récupération](/aide/scores/recuperation).
`,
    },
    {
      slug: 'ce-que-ton-modele-apprend',
      title: 'Ce que ton modèle apprend avec le temps',
      summary:
        'Ta ligne de base est exploitable à 7 jours et mûre à 28. La fatigue est lue sur ses cinq dimensions à 5 semaines.',
      body: `
| Après | Ce qui devient possible |
| --- | --- |
| 7 jours | Ta ligne de base devient exploitable |
| 28 jours | Elle est mûre, tes habitudes apparaissent |
| 5 semaines | La [fatigue](/aide/scores/fatigue) est lue sur ses cinq dimensions |

Les règles de calcul, elles, sont les mêmes pour tous. Ce qui devient personnel, c’est ta normale : tes propres mesures auxquelles chaque matin est comparé.

### Ton historique accélère tout

Avec Apple Santé, l’app envoie ta dernière année, et Strava tes 90 derniers jours : la lecture de ta charge n’attend pas cinq semaines. Garmin n’envoie que ce qui arrive après la connexion.
`,
    },
    {
      slug: 'memoire-des-decisions',
      title: 'La mémoire des décisions',
      summary:
        'Chaque conseil est gardé avec ce que tu as choisi et ce qui a suivi. Ton modèle ne repart pas de zéro chaque lundi, ni quand tu changes de montre.',
      body: `
Un exemple de ce que SharpIt garde :

1. **Conseillé** : alléger la séance de seuil.
2. **Choisi** : plan gardé.
3. **Ce qui a suivi** : fatigue en hausse sur trois jours.

Cette trace garde ce qui a été conseillé, choisi et constaté. SharpIt ne corrige pas encore ses calculs à partir d’elle. Elle appartient à ton compte, pas à ton appareil : changer de montre ne l’efface pas.
`,
    },
    {
      slug: 'statut-d-activite',
      title: 'Ton statut d’activité',
      summary:
        'Actif, en pause, blessé ou malade : un mode global qui oriente le plan et le coach, indépendamment du verdict du jour.',
      body: `
### Les quatre modes

| Statut | Effet |
| --- | --- |
| Actif | Charge et séances suivent le plan |
| En pause | Pas de charge volontaire : le plan est en veille jusqu’à la reprise |
| Blessé | Priorité sécurité : adapter ou reporter les séances à risque |
| Malade | Repos avant la charge : reprendre seulement quand le corps suit |

### Ce que ça change

Le [verdict du jour](/aide/methode/verdict-du-jour) lit ton état physiologique. Le statut d’activité dit **comment tu veux entraîner** tant que le mode dure. Le coach doit respecter ce statut : il ne propose pas une charge normale pendant une pause, une blessure ou une maladie.

### Durée

Tu peux garder le statut jusqu’à ce que tu le changes, ou jusqu’à une date. Une fois la date passée, SharpIt revient à Actif.

### Où le régler

Depuis le Résumé (Today), en haut : le libellé de ton statut ouvre le choix et la durée.
`,
    },
  ],
};
