import { describe, expect, it } from 'vitest';
import { normalizeExerciseKey } from './normalize';
import { exerciseCatalogSize, resolveExerciseMedia } from './resolve';

function expectCatalogId(label: string, id: string) {
  expect(resolveExerciseMedia(label)?.catalogId, label).toBe(id);
}

function assertBenchPressMedia() {
  const bench = resolveExerciseMedia('Développé couché barre');
  expect(bench?.catalogId).toBe('0025');
  expect(bench?.thumbUrl).toContain('/images/0025-');
  expect(bench?.thumbUrl).toContain('.jpg');
  expect(bench?.gifUrl).toContain('/videos/0025-');
  expect(bench?.gifUrl).toContain('.gif');
  expect(bench?.attribution).toContain('Gym visual');
}

describe('exercise catalog Phase 1', () => {
  it('loads the slim catalog', () => {
    expect(exerciseCatalogSize()).toBe(1324);
  });

  it('normalizes Garmin-style and French labels', () => {
    expect(normalizeExerciseKey('GOBLET_SQUAT')).toBe('goblet squat');
    expect(normalizeExerciseKey('Développé couché barre')).toBe('developpe couche barre');
  });

  it('resolves aliases to media URLs', () => {
    assertBenchPressMedia();
    expectCatalogId('GOBLET_SQUAT', '1760');
    expectCatalogId('pull-up', '0652');
  });

  it('resolves French Garmin labels from dogfood sessions', () => {
    const cases: Array<[string, string]> = [
      ['Pompe', '0662'],
      ['Dip avec poids du corps', '0251'],
      ['Squat sans charge', '1685'],
      ['Squat bulgare avec barre à disques', '0099'],
      ['Posture de la planche', '0464'],
      ['Abdominaux', '0274'],
      ['Étirement 90/90', '2567'],
      ['Étirement chat et vache', '1512'],
      ["Étirement posture de l'enfant", '1710'],
      ['Clamshell avec élastique', '3006'],
      ['Clam Shells', '3006'],
      ['Barbell Hip Thrust With Bench', '3562'],
    ];
    for (const [label, id] of cases) {
      expectCatalogId(label, id);
    }
  });

  it('resolves coach-written labels with brackets and « ou » alternatives (prod, Nov 2026)', () => {
    const cases: Array<[string, string]> = [
      ['Gobelet Squat (Tempo lent)', 'quads'],
      ['Gobelet Squat (Tempo lent 3-0-3)', 'quads'],
      ['Oiseau avec élastique (Band Pull-Apart)', 'delts'],
      ["Oiseau avec élastique (épaules vers l'arrière)", 'delts'],
      ['Tirage horizontal aux anneaux (Rowing)', 'upper back'],
      ['Tirage face avec élastique (Face Pull)', 'delts'],
      ['Tirage face à la poulie (Face Pull)', 'delts'],
      ['Gainage planche (isométrique)', 'abs'],
      ['Planche antéro-latérale (gainage)', 'abs'],
      ['Dips lestés ou poids du corps', 'triceps'],
      ['Dips (poids du corps ou lestés)', 'pectorals'],
      ['Tractions lestées ou poids du corps', 'lats'],
      ['Tractions (poids du corps ou lestées)', 'lats'],
      ['Fente arrière (Unilatéral)', 'quads'],
      ['Pont fessier (Glute Bridge)', 'glutes'],
      ['Excentrique mollets sur une marche (unilatéral)', 'calves'],
    ];
    for (const [label, target] of cases) {
      expect(resolveExerciseMedia(label)?.target, label).toBe(target);
    }
  });

  it('never shows other gear than the label says (prod, 31 Dec 2026)', () => {
    const cases: Array<[string, string]> = [
      ['Rowing haltère', 'dumbbell'],
      ['Soulevé de terre roumain avec haltères', 'dumbbell'],
      ['Fente avec haltères', 'dumbbell'],
      ['Mollet debout sur une jambe', 'body weight'],
      ['Tirage horizontal aux anneaux', 'body weight'],
    ];
    for (const [label, equipment] of cases) {
      expect(resolveExerciseMedia(label)?.equipment, label).toBe(equipment);
    }
    // Written by the coach that day, each opened a barbell.
    for (const label of [
      'Squat avec haltère (Gobelet) aux haltères',
      'Tirage horizontal aux anneaux (Rowing) aux anneaux',
      'Soulevé de terre roumain avec haltères avec haltères',
    ]) {
      expect(resolveExerciseMedia(label)?.equipment ?? 'none', label).not.toBe('barbell');
    }
  });

  it('leaves mobility work without a muscle', () => {
    expect(resolveExerciseMedia('Réveil articulaire complet')).toBeNull();
    expect(resolveExerciseMedia('Mobilité articulaire épaules et poignets')).toBeNull();
  });

  it('soft-fails on unknown labels', () => {
    expect(resolveExerciseMedia('xyzzy inventé 999')).toBeNull();
    expect(resolveExerciseMedia('')).toBeNull();
  });
});
