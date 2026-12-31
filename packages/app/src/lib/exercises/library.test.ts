import { describe, expect, it } from 'vitest';
import {
  canDoWith,
  EXERCISE_LIBRARY,
  gearLabel,
  libraryExercise,
  nearestExercises,
  strengthGearOf,
} from './library';
import { movementById, resolveMovement } from './movement-taxonomy';
import { getExerciseMediaByCatalogId } from './resolve';
import { statedGear } from './stated-gear';

const canDo = (name: string, gear: Parameters<typeof canDoWith>[1]) =>
  canDoWith(libraryExercise(name)!, gear);

describe('the exercise library', () => {
  it('gives every exercise a movement, and a picture done with the gear its name says', () => {
    for (const { name, catalogId, movement } of EXERCISE_LIBRARY) {
      expect(movementById(movement), name).not.toBeNull();
      expect(resolveMovement({ exercise: name }), name).not.toBeNull();
      const media = getExerciseMediaByCatalogId(catalogId);
      expect(media === null, name).toBe(catalogId === null);
      if (media) {
        expect(statedGear(name)?.fits(media) ?? true, `${name}: ${media.name}`).toBe(true);
      }
    }
  });

  it('shows no barbell, bench or machine for an exercise that asks for none', () => {
    for (const { name, catalogId, needs, gymOnly } of EXERCISE_LIBRARY) {
      const equipment = getExerciseMediaByCatalogId(catalogId)?.equipment ?? '';
      const asks = needs.flat();
      if (!gymOnly && !asks.includes('strength_barbell')) {
        expect(equipment, name).not.toMatch(/barbell|smith|machine|cable/);
      }
      if (asks.length === 0) {
        expect(equipment, name).not.toMatch(/dumbbell|band/);
      }
    }
  });

  it('knows a name with its brackets, and nothing longer', () => {
    expect(libraryExercise('Oiseau avec élastique (Band Pull-Apart)')?.name).toBe(
      'Oiseau avec élastique',
    );
    expect(libraryExercise('Gainage planche (Plank) classique')).toBeNull();
  });

  it('opens only what the athlete owns', () => {
    const home = { gym: false, owned: ['strength_dumbbells', 'mobility_bands'] as const };
    expect(canDo('Squat gobelet', home)).toBe(true);
    expect(canDo('Pont fessier avec élastique', home)).toBe(true);
    expect(canDo('Développé couché avec haltères', home)).toBe(false); // no bench
    expect(canDo('Squat avec barre', home)).toBe(false);
    expect(canDo('Tirage vertical à la poulie', home)).toBe(false);
    expect(canDo('Tirage vertical à la poulie', { gym: true, owned: [] })).toBe(true);
    expect(gearLabel(libraryExercise('Développé couché avec haltères')!)).toMatch(/haltères.*banc/);
  });

  it('reads what the athlete said of their gear', () => {
    expect(strengthGearOf({ strengthVenue: null, owned: [] })).toBeNull();
    expect(strengthGearOf({ strengthVenue: 'both', owned: [] })?.gym).toBe(true);
    expect(
      strengthGearOf({ strengthVenue: 'bodyweight', owned: ['strength_dumbbells'] })?.owned,
    ).toEqual([]);
  });

  it('points to the nearest exercise the gear allows', () => {
    const gear = { gym: false, owned: ['strength_dumbbells'] as const };
    expect(nearestExercises('Développé militaire', gear)[0]).toBe(
      'Développé militaire avec haltères',
    );
  });
});
