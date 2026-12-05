import { describe, expect, it } from 'vitest';
import { resolveEnduranceFieldsForPersist } from './coach-endurance-prescription';
import { contradictsIntensity, coherentTitle } from './session-coherence';

/** The three sessions the coach wrote for 2026-12-04, 12-05 and 12-08, as it authored them. */
const tempoBlock = (minutes: number, notes?: string) => ({
  blocks: [
    { steps: [{ kind: 'warmup' as const, minutes: 15 }] },
    { steps: [{ kind: 'interval' as const, minutes, effort: 'TEMPO' as const, notes }] },
    { steps: [{ kind: 'cooldown' as const, minutes: 5 }] },
  ],
});

const workNotes = (prescription: ReturnType<typeof resolveEnduranceFieldsForPersist>) =>
  prescription.endurancePrescription?.blocks
    .flatMap((b) => (b.kind === 'step' ? [b.step] : b.steps))
    .filter((s) => s.kind === 'interval')
    .map((s) => s.notes ?? null);

describe('contradictsIntensity', () => {
  it.each([
    ['Reste bien en zone 2, ne force pas dans les bosses.', 'TEMPO', true],
    ['Tempo Fondamentale', 'TEMPO', true],
    ['Course · Endurance', 'TEMPO', true],
    ['Footing en Z2', 'THRESHOLD', true],
    ['20 min au seuil', 'ENDURANCE', true],
    ['Course · Tempo Seuil (Reprise)', 'TEMPO', false],
    ['Sortie Longue Course', 'TEMPO', false],
    ['Respirer uniquement par le nez si possible.', 'TEMPO', false],
    ['Allure stable, buste droit.', 'ENDURANCE', false],
  ] as const)('%s at %s → %s', (text, intensity, expected) => {
    expect(contradictsIntensity(text, intensity)).toBe(expected);
  });
});

describe('a session the coach wrote comes back coherent', () => {
  it('drops a « zone 2 » note from a tempo step and keeps a title that names no intensity', () => {
    const resolved = resolveEnduranceFieldsForPersist({
      type: 'RUN',
      intensity: 'TEMPO',
      title: 'Sortie Longue Course',
      endurancePrescription: tempoBlock(50, 'Reste bien en zone 2, ne force pas dans les bosses.'),
    });
    expect(workNotes(resolved)).toEqual([null]);
    expect(resolved.title).toBe('Sortie Longue Course');
    expect(resolved.intensity).toBe('TEMPO');
  });

  it('retitles « Tempo Fondamentale » after the tempo its steps hold', () => {
    const resolved = resolveEnduranceFieldsForPersist({
      type: 'RUN',
      intensity: 'TEMPO',
      title: 'Tempo Fondamentale',
      endurancePrescription: tempoBlock(30, 'Respirer uniquement par le nez si possible.'),
    });
    expect(resolved.title).toBe('Course · Tempo');
    expect(workNotes(resolved)).toEqual(['Respirer uniquement par le nez si possible.']);
  });

  it('raises an ENDURANCE session whose only work is 20 min tempo, and its title with it', () => {
    const resolved = resolveEnduranceFieldsForPersist({
      type: 'RUN',
      intensity: 'ENDURANCE',
      title: 'Course · Endurance',
      endurancePrescription: tempoBlock(20, 'Allure stable, buste droit.'),
    });
    expect(resolved.intensity).toBe('TEMPO');
    expect(resolved.title).toBe('Course · Tempo');
    expect(resolved.description).toContain('20 min tempo');
  });

  it('keeps an easy run with strides easy: its work holds two intensities', () => {
    const resolved = resolveEnduranceFieldsForPersist({
      type: 'RUN',
      intensity: 'ENDURANCE',
      title: 'Footing + lignes droites',
      endurancePrescription: {
        blocks: [
          { steps: [{ kind: 'interval', minutes: 40, effort: 'ENDURANCE' }] },
          {
            times: 6,
            steps: [
              { kind: 'interval', minutes: 0.5, effort: 'VO2MAX' },
              { kind: 'recovery', minutes: 1, effort: 'RECOVERY' },
            ],
          },
        ],
      },
    });
    expect(resolved.intensity).toBe('ENDURANCE');
    expect(resolved.title).toBe('Footing + lignes droites');
  });

  it('leaves a session without intensity alone (a threshold test)', () => {
    const resolved = resolveEnduranceFieldsForPersist({
      type: 'RUN',
      intensity: null,
      endurancePrescription: tempoBlock(20),
    });
    expect(resolved.intensity).toBeNull();
    expect(resolved.title).toBeNull();
  });

  it('never retitles a strength session', () => {
    expect(coherentTitle('Renfo récup', 'STRENGTH', 'TEMPO')).toBe('Musculation · Tempo');
    const resolved = resolveEnduranceFieldsForPersist({
      type: 'STRENGTH',
      intensity: 'TEMPO',
      title: 'Renfo récup',
    });
    expect(resolved.title).toBe('Renfo récup');
  });
});
