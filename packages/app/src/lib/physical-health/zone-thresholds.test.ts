import { describe, expect, it } from 'vitest';
import {
  closingWindowDays,
  readingNoise,
  relapseWatchDays,
  trendThresholds,
  zoneTissue,
} from './zone-thresholds';

const calm = { peakSeverity: 3, peakImpact: 'MILD' };

describe('zoneTissue', () => {
  it('reads the tissue from the words, the injury before the place', () => {
    expect(zoneTissue({ category: 'PAIN', title: 'Tendon d’Achille gauche' })).toBe('tendon');
    expect(zoneTissue({ category: 'INJURY', title: 'Entorse', bodyPart: 'Genou' })).toBe(
      'ligament',
    );
    expect(
      zoneTissue({ category: 'INJURY', title: 'Fracture de fatigue', bodyPart: 'Tibia' }),
    ).toBe('bone');
    expect(zoneTissue({ category: 'PAIN', title: 'Ischios', bodyPart: 'Cuisse' })).toBe('muscle');
    expect(zoneTissue({ category: 'INJURY', title: 'Blessure', bodyPart: 'Cheville' })).toBe(
      'ligament',
    );
  });

  it('calls a pain it cannot place a joint, and never reads posture as a tissue', () => {
    expect(zoneTissue({ category: 'PAIN', title: 'Douleur', bodyPart: 'Dos' })).toBe('joint');
    expect(zoneTissue({ category: 'POSTURE', title: 'Tendon d’Achille' })).toBe('joint');
  });
});

describe('windows', () => {
  it('scales a muscle or tendon window with the episode, not a ligament', () => {
    const hamstring = { category: 'PAIN', title: 'Ischio' };
    expect(closingWindowDays(hamstring, calm)).toBe(21);
    expect(closingWindowDays(hamstring, { peakSeverity: 7, peakImpact: 'LIMITING' })).toBe(47);
    expect(
      closingWindowDays(
        { category: 'INJURY', title: 'Entorse' },
        { peakSeverity: 8, peakImpact: 'STOPPED' },
      ),
    ).toBe(42);
  });

  it('watches a muscle that stopped training longer', () => {
    const calf = { category: 'INJURY', title: 'Mollet' };
    expect(relapseWatchDays(calf, calm)).toBe(60);
    expect(relapseWatchDays(calf, { peakSeverity: 7, peakImpact: 'STOPPED' })).toBe(90);
  });
});

describe('trendThresholds', () => {
  it('starts from 2 points both ways before the noise is known', () => {
    expect(readingNoise([4, 3, 4])).toBeNull();
    expect(trendThresholds([4, 3, 4])).toEqual({ worsen: 2, improve: 2 });
  });

  it('raises the alarm at 1.5 points for an athlete whose readings barely move', () => {
    expect(trendThresholds([3, 3, 3, 3])).toEqual({ worsen: 1.5, improve: 2 });
  });

  it('asks 30 % of a high starting pain to call it better', () => {
    expect(trendThresholds([8, 8, 8]).improve).toBeCloseTo(2.4);
  });

  it('asks more of a noisy athlete, within a cap', () => {
    const noisy = trendThresholds([2, 6, 2, 6, 2]);
    expect(noisy.improve).toBe(4);
    expect(noisy.worsen).toBe(2);
  });
});
