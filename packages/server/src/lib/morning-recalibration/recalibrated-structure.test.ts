import { describe, expect, it } from 'vitest';
import { recalibratedStructure } from './recalibrated-structure';

const EASY_RUN = {
  version: 1,
  sport: 'RUN',
  blocks: [
    {
      kind: 'step',
      step: {
        kind: 'warmup',
        duration: { type: 'time', seconds: 900 },
        target: { metric: 'none' },
      },
    },
    {
      kind: 'step',
      step: {
        kind: 'interval',
        duration: { type: 'time', seconds: 3300 },
        target: { metric: 'pace', pctMin: 72.5, pctMax: 87.5 },
      },
    },
    {
      kind: 'step',
      step: {
        kind: 'cooldown',
        duration: { type: 'time', seconds: 600 },
        target: { metric: 'none' },
      },
    },
  ],
};

describe('recalibratedStructure', () => {
  it('fits the steps of a lightened run to its new length and writes the description again', () => {
    const structure = recalibratedStructure({
      type: 'RUN',
      endurancePrescription: EASY_RUN,
      durationMin: 60,
      intensity: 'RECOVERY',
      toDescription: '15 min échauffement · 55 min endurance · 10 min retour au calme',
    });
    expect(structure.description).toBe(
      '15 min échauffement · 35 min récup · 10 min retour au calme',
    );
    expect(structure.endurancePrescription?.blocks).toHaveLength(3);
  });

  it('takes the repeats out of a hard session made easy, and fills its length', () => {
    const structure = recalibratedStructure({
      type: 'RUN',
      endurancePrescription: {
        ...EASY_RUN,
        blocks: [
          {
            kind: 'repeat',
            iterations: 6,
            steps: [
              {
                kind: 'interval',
                duration: { type: 'distance', meters: 1000 },
                target: { metric: 'pace', pctMin: 97.5, pctMax: 102.5 },
              },
            ],
          },
        ],
      },
      durationMin: 45,
      intensity: 'ENDURANCE',
      toDescription: null,
    });
    expect(structure.endurancePrescription?.blocks).toHaveLength(1);
    expect(structure.description).toBe('45 min endurance');
  });

  it('puts tempo blocks in an easy run moved to tempo, with the load they ask', () => {
    const structure = recalibratedStructure({
      type: 'RUN',
      endurancePrescription: EASY_RUN,
      durationMin: 80,
      fromIntensity: 'ENDURANCE',
      intensity: 'TEMPO',
      toDescription: null,
      load: 60,
    });
    expect(structure.description).toBe(
      '15 min échauffement · 22 min endurance · 3× (9 min tempo + 2 min récup) · 10 min retour au calme',
    );
    expect(structure.load).toBeGreaterThan(60);
  });

  it('keeps a strength session’s adapted prose and touches no steps', () => {
    expect(
      recalibratedStructure({
        type: 'STRENGTH',
        endurancePrescription: null,
        durationMin: 30,
        intensity: 'RECOVERY',
        toDescription: 'Version allégée',
      }),
    ).toEqual({ description: 'Version allégée' });
  });

  it('leaves an endurance session without steps to be derived, as before', () => {
    expect(
      recalibratedStructure({
        type: 'BIKE',
        endurancePrescription: null,
        durationMin: 60,
        intensity: 'RECOVERY',
        toDescription: 'Sortie souple',
      }),
    ).toEqual({ description: 'Sortie souple' });
  });

  it('renames a title that names the old intensity, and leaves one that does not', () => {
    const base = {
      type: 'RUN',
      endurancePrescription: null,
      durationMin: 30,
      fromIntensity: 'RECOVERY' as const,
      intensity: 'ENDURANCE' as const,
      toDescription: null,
    };
    expect(recalibratedStructure({ ...base, title: 'Récupération 30min' }).title).toBe(
      'Endurance 30min',
    );
    expect(recalibratedStructure({ ...base, title: 'Footing' }).title).toBeUndefined();
  });

  it('gives an endurance title naming the other side a plain name when pushed to tempo (ADR-184)', () => {
    const pushed = recalibratedStructure({
      type: 'BIKE',
      endurancePrescription: null,
      durationMin: 75,
      fromIntensity: 'ENDURANCE',
      intensity: 'TEMPO',
      title: 'Vélo Fondamental',
      toDescription: null,
    });

    expect(pushed.title).toBe('Vélo · Tempo');
  });

  it('never renames a strength title, whatever it names', () => {
    const lightened = recalibratedStructure({
      type: 'STRENGTH',
      endurancePrescription: null,
      durationMin: 40,
      fromIntensity: 'THRESHOLD',
      intensity: 'RECOVERY',
      title: 'Renfo tempo lent',
      toDescription: null,
    });

    expect(lightened.title).toBeUndefined();
  });

  it('writes a pushed strength session’s sets and loads', () => {
    const structure = recalibratedStructure({
      type: 'STRENGTH',
      endurancePrescription: null,
      strengthPrescription: {
        version: 1,
        sets: [{ exercise: 'Squat', sets: 3, reps: 10, weightKg: 40, order: 0 }],
      },
      durationMin: 30,
      fromIntensity: 'RECOVERY',
      intensity: 'ENDURANCE',
      toDescription: 'Version un cran plus exigeante',
    });
    expect(structure.strengthPrescription?.sets[0]).toMatchObject({ sets: 4, weightKg: 44 });
  });
});
