import { describe, expect, it } from 'vitest';
import { REHAB_PROGRAMMES, programmeById } from './catalog';
import { presentProgramme } from './programme-v1';
import { currentPhase, isNotWorking } from './progress';

const NOW = new Date('2026-12-25T18:00:00Z');
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
/** A zone whose readings are [days ago, severity]. */
const zone = (...readings: [number, number][]) => ({
  severity: readings.at(-1)?.[1] ?? null,
  checkins: readings.map(([days, severity]) => ({ date: ago(days), severity })),
});
const sciatica = programmeById('sciatica')!;
const outToeing = programmeById('out-toeing')!;
const phase = (of: ReturnType<typeof zone>, startedDaysAgo: number) =>
  currentPhase(sciatica, of, ago(startedDaysAgo), NOW);

describe('currentPhase', () => {
  it('starts by settling the pain', () => {
    expect(phase(zone([0, 3]), 0)).toBe('calm');
    expect(phase(zone(), 40)).toBe('calm');
  });

  it('does not make a pain quiet for weeks start over, nor give it back impact on day one', () => {
    expect(phase(zone([20, 1], [12, 1], [4, 1], [0, 1]), 0)).toBe('rebuild');
  });

  it('moves on after a week under the ceiling, then another', () => {
    expect(phase(zone([10, 3], [2, 2]), 10)).toBe('rebuild');
    expect(phase(zone([18, 3], [10, 2], [2, 1]), 18)).toBe('return');
  });

  it('steps back on a flare', () => {
    expect(phase(zone([18, 3], [10, 2], [2, 1], [0, 5]), 18)).toBe('rebuild');
  });

  it('moves a build on with the weeks, since it does not hurt', () => {
    const at = (days: number) => currentPhase(outToeing, zone(), ago(days), NOW);
    expect([at(0), at(30), at(60)]).toEqual(['calm', 'rebuild', 'return']);
  });
});

describe('presentProgramme', () => {
  const show = (of: ReturnType<typeof zone>, id = 'sciatica') =>
    presentProgramme(programmeById(id)!, of, { startedAt: ago(1), now: NOW, locale: 'fr' });

  it('gives no exercise to a pain too strong, or sore at rest', () => {
    expect(show(zone([0, 6]))).toMatchObject({ seeSomeone: 'too-sore', phases: [] });
    const atRest = { severity: 4, checkins: [{ date: ago(0), severity: 4, moment: 'REST' }] };
    expect(show(atRest as ReturnType<typeof zone>).seeSomeone).toBe('too-sore');
  });

  it('sends a suspected stress fracture to a doctor whatever the pain', () => {
    expect(show(zone([0, 1]), 'bone-stress')).toMatchObject({ seeSomeone: 'referral', phases: [] });
  });

  it('says so when weeks of it changed nothing', () => {
    expect(isNotWorking(sciatica, zone([30, 4], [1, 4]), ago(29), NOW)).toBe(true);
    expect(isNotWorking(sciatica, zone([30, 4], [1, 2]), ago(29), NOW)).toBe(false);
  });

  it('writes every programme in both languages, its drawings found', () => {
    for (const programme of REHAB_PROGRAMMES) {
      for (const locale of ['fr', 'en'] as const) {
        const shown = presentProgramme(programme, zone(), { startedAt: null, now: NOW, locale });
        expect(JSON.stringify(shown), programme.id).not.toContain('undefined');
        const drawn = shown.phases.flatMap(({ exercises }) => exercises);
        expect(drawn.every(({ catalogId, thumbUrl }) => !catalogId === !thumbUrl)).toBe(true);
      }
    }
  });
});
