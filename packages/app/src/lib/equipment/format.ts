import {
  EQUIPMENT_CATALOG,
  EQUIPMENT_SPORT_LABELS,
  EQUIPMENT_SPORTS,
  STRENGTH_VENUE_OPTIONS,
  type EquipmentSport,
} from '@sharpit/app/lib/equipment/catalog';
import { canDoWith, EXERCISE_LIBRARY, strengthGearOf } from '@sharpit/app/lib/exercises/library';
import { hasConfiguredEquipment } from '@sharpit/app/lib/equipment/parse';
import type { AthleteEquipment } from '@sharpit/app/lib/equipment/types';

/** Portable load travels across sports — it is listed under STRENGTH but usable on the run. */
const PORTABLE_LOAD_ID = 'strength_weighted_vest';
const PORTABLE_LOAD_RUN_NOTE = 'Lest portable disponible (côtes lestées, rucking)';

function venueLabel(venue: AthleteEquipment['strengthVenue']): string | null {
  if (venue === undefined || venue === null) {
    return null;
  }
  return STRENGTH_VENUE_OPTIONS.find((option) => option.id === venue)?.title ?? venue;
}

function linesForSport(equipment: AthleteEquipment, sport: EquipmentSport): string[] {
  const lines: string[] = [];

  if (sport === 'STRENGTH') {
    const venue = venueLabel(equipment.strengthVenue);
    if (venue) {
      lines.push(
        equipment.strengthVenue === 'gym' || equipment.strengthVenue === 'both'
          ? `Lieu : ${venue} (matériel salle disponible sans inventaire)`
          : `Lieu : ${venue}`,
      );
    }
  }

  const ownedLabels = EQUIPMENT_CATALOG.filter(
    (item) => item.sport === sport && equipment.owned.includes(item.id),
  ).map((item) => item.label);

  if (ownedLabels.length) {
    lines.push(`Matériel : ${ownedLabels.join(', ')}`);
  }
  if (sport === 'STRENGTH' && equipment.maxDumbbellKg) {
    lines.push(
      `Haltère le plus lourd : ${equipment.maxDumbbellKg} kg (à la maison, jamais plus : ajoute des répétitions ou ralentis la descente)`,
    );
  }

  if (sport === 'RUN' && equipment.owned.includes(PORTABLE_LOAD_ID)) {
    lines.push(PORTABLE_LOAD_RUN_NOTE);
  }

  return lines;
}

/** The names the coach may write in a strength session: what the athlete's gear allows (ADR-252). */
function formatPossibleExercises(equipment: AthleteEquipment | null | undefined): string {
  const gear = (equipment && strengthGearOf(equipment)) ?? { gym: false, owned: [] };
  const names = (isOpen: boolean) =>
    EXERCISE_LIBRARY.filter((exercise) => canDoWith(exercise, gear) === isOpen)
      .map(({ name }) => name)
      .join(' · ');
  const gymOnly = gear.gym
    ? ''
    : `\nEn plus, seulement si l'athlète dit faire CETTE séance en salle (atGym=true) : ${names(false)}`;
  return `### Exercices possibles (renfo et mobilité)\nListe fermée, déjà filtrée par ce matériel. Recopie le nom tel quel ; tout autre nom est refusé à l'enregistrement.\n${names(true)}${gymOnly}`;
}

/** Compact markdown block for the coach system prompt. */
export function formatEquipmentForCoach(equipment: AthleteEquipment | null | undefined): string {
  const lines: string[] = ['## Équipement disponible'];

  if (!equipment || !hasConfiguredEquipment(equipment)) {
    lines.push(
      'Non renseigné. Reste sur le minimal universel (course outdoor, vélo outdoor si pertinent, poids du corps) et évite tout matériel spécifique.',
      formatPossibleExercises(equipment),
    );
    return lines.join('\n');
  }

  lines.push(
    'IMPÉRATIF : ne propose que des séances réalisables avec le matériel ci-dessous. Une inscription salle débloque le matériel de musculation standard (machines, racks, câbles) sans inventaire détaillé.',
  );

  for (const sport of EQUIPMENT_SPORTS) {
    const sportLines = linesForSport(equipment, sport);
    if (!sportLines.length) {
      continue;
    }
    lines.push(`- ${EQUIPMENT_SPORT_LABELS[sport]} : ${sportLines.join(' · ')}`);
  }

  lines.push(formatPossibleExercises(equipment));
  return lines.join('\n');
}

function strengthEquipmentHint(equipment: AthleteEquipment): string | null {
  if (equipment.strengthVenue === 'gym' || equipment.strengthVenue === 'both') {
    return 'Avec une salle, SharpIt peut proposer du renfo machines / racks / câbles.';
  }
  if (equipment.strengthVenue === 'home') {
    return equipment.owned.some((id) => id.startsWith('strength_'))
      ? 'Séances adaptées à ton matériel maison.'
      : 'Précise ton matériel maison pour débloquer des séances chargées.';
  }
  if (equipment.strengthVenue === 'bodyweight') {
    return 'Séances au poids du corps uniquement.';
  }
  return null;
}

const SPORT_EQUIPMENT_HINTS: Partial<Record<EquipmentSport, { itemId: string; hint: string }>> = {
  BIKE: { itemId: 'bike_home_trainer', hint: 'Plan B indoor possible via home trainer.' },
  SWIM: { itemId: 'swim_pool', hint: 'Natation structurée possible avec accès piscine.' },
  RUN: { itemId: 'run_treadmill', hint: 'Course indoor possible sur tapis.' },
};

function genericEquipmentCountHint(count: number): string {
  const plural = count > 1 ? 's' : '';
  return `${count} capacité${plural} prise${plural} en compte pour la génération.`;
}

function sportSpecificEquipmentHint(
  sport: EquipmentSport,
  equipment: AthleteEquipment,
  count: number,
): string | null {
  const configured = SPORT_EQUIPMENT_HINTS[sport];
  if (
    configured &&
    equipment.owned.includes(configured.itemId as (typeof equipment.owned)[number])
  ) {
    return configured.hint;
  }
  return genericEquipmentCountHint(count);
}

/** One-line coach hint under a sport section in the UI. */
export function equipmentSportHint(
  equipment: AthleteEquipment,
  sport: EquipmentSport,
): string | null {
  if (sport === 'STRENGTH') {
    return strengthEquipmentHint(equipment);
  }

  if (sport === 'RUN' && equipment.owned.includes(PORTABLE_LOAD_ID)) {
    return 'Côtes et rucking lestés possibles avec ton gilet.';
  }

  const count = EQUIPMENT_CATALOG.filter(
    (item) => item.sport === sport && equipment.owned.includes(item.id),
  ).length;
  if (count === 0) {
    return null;
  }

  return sportSpecificEquipmentHint(sport, equipment, count);
}
