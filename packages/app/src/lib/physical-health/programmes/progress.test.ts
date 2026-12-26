import { describe, expect, it } from 'vitest';
import { REHAB_PROGRAMMES, programmeById } from './catalog';
import { presentProgramme } from './programme-v1';
import { currentPhase, isNotWorking, phaseToConfirm } from './progress';

const NOW = new Date('2026-12-25T18:00:00Z');
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
/** A zone whose readings are [days ago, severity]. */
const zone = (...readings: [number, number][]) => ({
  severity: readings.at(-1)?.[1] ?? null,
  checkins: readings.map(([days, severity]) => ({ date: ago(days), severity })),
});
const sciatica = programmeById('sciatica')!;
const outToeing = programmeById('out-toeing')!;
/** What the pain opens, for an athlete who said yes to everything. */
const phase = (of: ReturnType<typeof zone>, startedDaysAgo: number) =>
  currentPhase(sciatica, { ...of, programmePhase: 'return' }, ago(startedDaysAgo), NOW);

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

describe('what the athlete confirms', () => {
  const quiet = zone([18, 3], [10, 2], [2, 1]);
  const at = (programmePhase?: string) => {
    const said = { ...quiet, programmePhase };
    return [
      currentPhase(sciatica, said, ago(18), NOW),
      phaseToConfirm(sciatica, said, ago(18), NOW),
    ];
  };

  it('keeps a quiet pain where it is until they say they can do more, one step at a time', () => {
    expect(at()).toEqual(['calm', 'rebuild']);
    expect(at('rebuild')).toEqual(['rebuild', 'return']);
    expect(at('return')).toEqual(['return', null]);
  });

  it('asks nothing while the pain has opened nothing, nor of a build', () => {
    expect(phaseToConfirm(sciatica, zone([0, 3]), ago(0), NOW)).toBeNull();
    expect(phaseToConfirm(outToeing, zone(), ago(60), NOW)).toBeNull();
  });

  it('never lets their yes go further than the pain does', () => {
    const sore = { ...zone([18, 3], [10, 5], [2, 4]), programmePhase: 'return' };
    expect(currentPhase(sciatica, sore, ago(18), NOW)).toBe('calm');
  });

  it('names the phase waiting, and none before starting or when too sore', () => {
    const show = (of: Parameters<typeof presentProgramme>[1], startedAt: Date | null) =>
      presentProgramme(sciatica, of, { startedAt, now: NOW, locale: 'fr' }).toConfirm;
    expect(show(quiet, ago(18))).toEqual({ key: 'rebuild', title: 'Reconstruire' });
    expect(show(quiet, null)).toBeNull();
    expect(show(zone([18, 3], [10, 2], [2, 1], [0, 7]), ago(18))).toBeNull();
  });
});

describe('the programmes themselves', () => {
  const said = (id: string) => JSON.stringify(programmeById(id));

  it('ask of a balance what a healthy adult can do: eyes closed, 15 seconds is a good try', () => {
    for (const { id } of REHAB_PROGRAMMES) {
      expect(said(id), id).not.toMatch(/30 secondes sur un pied, yeux fermés/);
    }
  });

  it('hop on one foot without pain before running on a sore shin or calf', () => {
    for (const id of ['shin-splints', 'calf-strain']) {
      expect(programmeById(id)!.phases[1].nextWhen.fr, id).toMatch(
        /sauts sur un pied sans douleur/,
      );
    }
  });

  it('look for a tired bone behind the hip, the groin and the heel', () => {
    for (const id of ['hip-flexor', 'adductor-groin', 'gluteal-tendinopathy', 'plantar-heel']) {
      expect(programmeById(id)!.consult.fr.join(), id).toMatch(/Tu manges peu/);
    }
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
