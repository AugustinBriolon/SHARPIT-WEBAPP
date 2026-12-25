/**
 * The words an athlete names a body part, a feeling or an injury with, in French and English
 * (ADR-231). Written with their accents: they are also what a misspelt word is corrected to.
 * Pure: no I/O, no React.
 */

/** Each word with the body part it points at, spelled as the app offers it; null: off the list. */
export const PLACE_WORDS: ReadonlyArray<readonly [part: string | null, words: readonly string[]]> =
  [
    ['Pied', ['pied', 'talon', 'orteil', 'voûte plantaire', 'plante', 'métatarse', 'foot', 'feet']],
    ['Pied', ['heel', 'toe', 'arch', 'avant-pied', 'ongle', 'coup de pied']],
    ['Cheville', ['cheville', 'malléole', 'ankle']],
    ["Tendon d'Achille", ["tendon d'achille", 'achille', 'achilles']],
    ['Mollet', ['mollet', 'soléaire', 'jumeau', 'calf', 'calves']],
    ['Tibia', ['tibia', 'jambe', 'shin', 'leg', 'péroné']],
    ['Genou', ['genou', 'rotule', 'rotulien', 'ménisque', 'knee', 'kneecap', 'meniscus']],
    ['Quadriceps', ['quadriceps', 'cuisse', 'quad', 'thigh']],
    ['Ischio', ['ischio', 'ischio-jambier', 'arrière de cuisse', 'hamstring']],
    ['Adducteurs', ['adducteur', 'aine', 'entrejambe', 'adductor', 'groin', 'pubis']],
    ['Hanche', ['hanche', 'trochanter', 'hip']],
    ['Fessier', ['fessier', 'fesse', 'piriforme', 'pyramidal', 'glute', 'buttock', 'piriformis']],
    ['Psoas', ['psoas']],
    ['Bassin', ['bassin', 'sacrum', 'coccyx', 'sacro-iliaque', 'pelvis', 'tailbone']],
    ['Abdominaux', ['abdominaux', 'abdos', 'abdomen', 'ventre', 'oblique', 'abs', 'stomach']],
    ['Lombaires', ['lombaire', 'bas du dos', 'rein', 'lower back', 'nerf sciatique', 'sciatique']],
    ['Lombaires', ['sciatica', 'sciatic nerve']],
    ['Dos', ['dos', 'haut du dos', 'colonne', 'vertèbre', 'dorsale', 'omoplate', 'upper back']],
    ['Dos', ['back', 'spine', 'shoulder blade']],
    ['Trapèzes', ['trapèze', 'traps']],
    ['Épaule', ['épaule', 'coiffe', 'deltoïde', 'clavicule', 'shoulder', 'rotator cuff']],
    [
      'Pectoraux',
      ['pectoraux', 'pectoral', 'poitrine', 'sternum', 'thorax', 'côte', 'chest', 'rib'],
    ],
    ['Cou', ['cou', 'nuque', 'cervicale', 'neck']],
    ['Bras', ['bras', 'biceps', 'triceps', 'upper arm', 'arm']],
    ['Coude', ['coude', 'épicondyle', 'elbow']],
    ['Poignet', ['poignet', 'main', 'doigt', 'pouce', 'avant-bras', 'wrist', 'hand', 'finger']],
    ['Poignet', ['thumb', 'forearm']],
    [null, ['tête', 'crâne', 'front', 'tempe', 'mâchoire', 'dent', 'œil', 'yeux', 'oreille']],
    [null, ['nez', 'gorge', 'visage', 'peau', 'estomac', 'intestin', 'poumon', 'cœur', 'corps']],
    [null, ['head', 'jaw', 'tooth', 'eye', 'ear', 'throat', 'skin', 'gut', 'lung', 'body']],
    [
      null,
      ['muscle', 'tendon', 'ligament', 'articulation', 'nerf', 'os', 'joint', 'nerve', 'bone'],
    ],
  ];

/** What is felt: alone, it says something is wrong but not where. */
export const FEELING_WORDS: readonly string[] = [
  ...['mal', 'douleur', 'douloureux', 'douloureuse', 'gêne', 'gêné', 'raide', 'raideur', 'tension'],
  ...['tendu', 'pointe', 'brûlure', 'pincement', 'tiraillement', 'fourmis', 'fourmillement'],
  ...['engourdi', 'engourdissement', 'gonflé', 'gonflement', 'bloqué', 'blocage', 'craque'],
  ...['faiblesse', 'instable', 'sensible', 'crampe', 'spasme', 'mobilité', 'souplesse', 'posture'],
  ...['blessure', 'blessé', 'choc', 'chute', 'coup', 'opération', 'opéré', 'cicatrice'],
  ...['pain', 'painful', 'sore', 'soreness', 'ache', 'aching', 'hurt', 'hurts', 'stiff'],
  ...['stiffness', 'tight', 'tightness', 'numb', 'tingling', 'swollen', 'swelling', 'injury'],
  ...['injured', 'weak', 'unstable', 'cramp', 'mobility', 'surgery', 'fall', 'discomfort'],
];

/** Injuries and conditions with a name of their own: real without a body part beside them. */
export const CONDITION_WORDS: readonly string[] = [
  ...['tendinite', 'tendinopathie', 'entorse', 'foulure', 'déchirure', 'élongation', 'claquage'],
  ...['contracture', 'courbature', 'fracture', 'fissure', 'luxation', 'subluxation', 'rupture'],
  ...['périostite', 'aponévrosite', 'bursite', 'arthrose', 'arthrite', 'hernie', 'lumbago'],
  ...['lombalgie', 'cervicalgie', 'dorsalgie', 'torticolis', 'pubalgie', 'cruralgie', 'névralgie'],
  ...['scoliose', 'cyphose', 'lordose', 'hyperlordose', 'inflammation', 'hématome', 'ampoule'],
  ...['migraine', 'vertige', 'asthme', 'anémie', 'fièvre', 'grippe', 'endométriose', 'règles'],
  ...['tendinitis', 'tendinopathy', 'sprain', 'strain', 'tear', 'bruise', 'blister', 'hernia'],
  ...['bursitis', 'arthritis', 'scoliosis', 'headache', 'asthma', 'fever', 'periods'],
];

export const LEFT_WORDS: readonly string[] = ['gauche', 'left'];
export const RIGHT_WORDS: readonly string[] = ['droit', 'droite', 'right'];
export const BOTH_WORDS: readonly string[] = ['deux', 'both', 'bilatéral'];

/** Said around the point, never the point: they neither match nor get corrected. */
export const LINK_WORDS: ReadonlySet<string> = new Set(
  (
    'le la les l un une des du de d au aux a en et ou est es suis ai j je me m mon ma mes son sa ' +
    'ses sur sous dans vers par pour avec sans quand depuis que qui se s c ce ca cet cette ne n pas ' +
    'tres trop peu un plus moins tout toute the a an my in of on at to and or is are i with when'
  ).split(' '),
);
