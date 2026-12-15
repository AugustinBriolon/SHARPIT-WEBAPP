import { describe, expect, it } from 'vitest';
import { summarizeAiReferrals } from './ai-referrals';

describe('summarizeAiReferrals', () => {
  it('adds up the days per assistant and per landing page, largest first', () => {
    const summary = summarizeAiReferrals([
      { source: 'chatgpt', path: '/', visits: 2 },
      { source: 'chatgpt', path: '/guides/vma', visits: 3 },
      { source: 'perplexity', path: '/guides/vma', visits: 1 },
      { source: 'chatgpt', path: '/', visits: 1 },
    ]);
    expect(summary.total).toBe(7);
    expect(summary.bySource).toEqual([
      { source: 'chatgpt', visits: 6 },
      { source: 'perplexity', visits: 1 },
    ]);
    expect(summary.topPages).toEqual([
      { path: '/guides/vma', visits: 4 },
      { path: '/', visits: 3 },
    ]);
  });

  it('keeps the eight most visited pages', () => {
    const rows = Array.from({ length: 10 }, (_, i) => ({
      source: 'claude' as const,
      path: `/p${i}`,
      visits: i + 1,
    }));
    const pages = summarizeAiReferrals(rows).topPages;
    expect(pages).toHaveLength(8);
    expect(pages[0]).toEqual({ path: '/p9', visits: 10 });
  });

  it('reads an empty month as zero', () => {
    expect(summarizeAiReferrals([])).toEqual({
      windowDays: 30,
      total: 0,
      bySource: [],
      topPages: [],
    });
  });
});
