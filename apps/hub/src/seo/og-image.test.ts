import { describe, expect, it } from 'vitest';
import { clip } from './og-image';

describe('the share card text', () => {
  it('keeps short lines and cuts long ones on a word', () => {
    expect(clip('Court.')).toBe('Court.');
    const cut = clip('mot '.repeat(60), 20);
    expect(cut).toBe('mot mot mot mot mot…');
    expect(cut.length).toBeLessThanOrEqual(21);
  });
});
