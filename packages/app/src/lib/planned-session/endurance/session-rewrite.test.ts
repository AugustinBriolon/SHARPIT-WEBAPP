import { describe, expect, it } from 'vitest';
import { formatEndurancePrescriptionSummary as read } from './coach-endurance-prescription';
import { endurancePlannedSeconds, type EndurancePrescription } from './endurance-prescription';
import { defaultTargetForIntensity } from './endurance-targets';
import { enduranceDose } from './session-dose';
import {
  addWorkBlocks,
  flattenToEasy,
  impliedPrescription,
  rewriteEndurance,
  trimWork,
} from './session-rewrite';

const ride = impliedPrescription('BIKE', 75, 'ENDURANCE');

const sixByThree: EndurancePrescription = {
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
      kind: 'repeat',
      iterations: 6,
      steps: [
        {
          kind: 'interval',
          duration: { type: 'time', seconds: 180 },
          target: defaultTargetForIntensity('RUN', 'VO2MAX').target,
        },
        { kind: 'recovery', duration: { type: 'time', seconds: 120 }, target: { metric: 'none' } },
      ],
    },
  ],
};

describe('enduranceDose', () => {
  it('reads a whole outing moved to tempo as the power meter did, not as +10 %', () => {
    // Measured: 75 min rides scored 47 and 52 at endurance, 75 and 77 once moved to tempo.
    const tempo = impliedPrescription('BIKE', 75, 'TEMPO');
    const ratio =
      enduranceDose({ prescription: tempo, intensity: 'TEMPO' }).stress /
      enduranceDose({ prescription: ride, intensity: 'ENDURANCE' }).stress;
    expect(ratio).toBeGreaterThan(1.4);
    expect(ratio).toBeLessThan(1.65);
  });

  it('times a distance at the speed the step holds', () => {
    const swim: EndurancePrescription = {
      version: 1,
      sport: 'SWIM',
      blocks: [
        {
          kind: 'step',
          step: {
            kind: 'interval',
            duration: { type: 'distance', meters: 400 },
            target: { metric: 'pace', pctMin: 100, pctMax: 100 },
          },
        },
      ],
    };
    const thresholds = { swimCssSecPer100m: 100, runThresholdPaceSecPerKm: null };
    expect(
      enduranceDose({ prescription: swim, intensity: 'TEMPO', thresholds }).totalSec,
    ).toBeCloseTo(400);
  });
});

describe('addWorkBlocks', () => {
  it('puts blocks of tempo inside the ride, at the same length', () => {
    const raised = addWorkBlocks(ride, 'TEMPO')!;
    expect(read(raised)).toBe(
      '15 min échauffement · 17 min endurance · 3× (8 min tempo + 3 min récup) · 10 min retour au calme',
    );
    expect(endurancePlannedSeconds(raised)).toBe(75 * 60);
  });

  it('keeps the length whatever the sport, the session and the intensity', () => {
    for (const sport of ['RUN', 'BIKE', 'SWIM'] as const) {
      for (const to of ['TEMPO', 'THRESHOLD', 'VO2MAX', 'RACE'] as const) {
        for (let minutes = 20; minutes <= 240; minutes += 5) {
          const easy = impliedPrescription(sport, minutes, 'ENDURANCE');
          const raised = addWorkBlocks(easy, to);
          if (raised) {
            expect(endurancePlannedSeconds(raised)).toBe(minutes * 60);
            expect(enduranceDose({ prescription: raised, intensity: to }).workSec).toBeGreaterThan(
              0,
            );
          }
        }
      }
    }
  });

  it('leaves an outing too short to hold two blocks', () => {
    expect(addWorkBlocks(impliedPrescription('RUN', 25, 'ENDURANCE'), 'TEMPO')).toBeNull();
  });

  it('swims existing sets faster and leaves the drills alone', () => {
    const easy = defaultTargetForIntensity('SWIM', 'ENDURANCE').target;
    const set = (stroke: 'free' | 'drill', meters: number) => ({
      kind: 'repeat' as const,
      iterations: 4,
      steps: [
        {
          kind: 'interval' as const,
          duration: { type: 'distance' as const, meters },
          target: easy,
          stroke,
        },
      ],
    });
    const raised = addWorkBlocks(
      { version: 1, sport: 'SWIM', blocks: [set('drill', 50), set('free', 200)] },
      'TEMPO',
    )!;
    const targets = raised.blocks.map((block) =>
      block.kind === 'repeat' ? block.steps[0]!.target : null,
    );
    expect(targets).toEqual([easy, defaultTargetForIntensity('SWIM', 'TEMPO').target]);
  });
});

describe('trimWork', () => {
  it('takes repeats out and keeps their intensity', () => {
    const trimmed = trimWork(sixByThree, 'VO2MAX', 0.6)!;
    expect(read(trimmed)).toBe('15 min échauffement · 4× (3 min VO2max + 2 min récup)');
  });

  it('has nothing to take from an easy outing', () => {
    expect(trimWork(ride, 'ENDURANCE', 0.6)).toBeNull();
  });
});

describe('flattenToEasy', () => {
  it('takes the work out and fills the new length with easy running', () => {
    const easy = flattenToEasy({
      prescription: sixByThree,
      durationMin: 35,
      from: 'VO2MAX',
      to: 'ENDURANCE',
    });
    expect(read(easy)).toBe('15 min échauffement · 20 min endurance');
  });
});

describe('rewriteEndurance', () => {
  it('drops a note that names the other side of the line', () => {
    const noted: EndurancePrescription = {
      ...ride,
      blocks: ride.blocks.map((block) =>
        block.kind === 'step' && block.step.kind === 'interval'
          ? { ...block, step: { ...block.step, notes: 'Reste bien en zone 2' } }
          : block,
      ),
    };
    const raised = rewriteEndurance({
      prescription: noted,
      durationMin: 75,
      from: 'ENDURANCE',
      to: 'TEMPO',
    })!;
    const [, easy, work] = raised.blocks;
    expect(easy?.kind === 'step' && easy.step.notes).toBe('Reste bien en zone 2');
    expect(work?.kind === 'repeat' && work.steps[0]!.notes).toBeUndefined();
  });

  it('moves repeats from one hard intensity to another without changing them', () => {
    const moved = rewriteEndurance({
      prescription: sixByThree,
      durationMin: 45,
      from: 'VO2MAX',
      to: 'THRESHOLD',
    })!;
    expect(read(moved)).toBe('15 min échauffement · 6× (3 min seuil + 2 min récup)');
  });
});
