import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './handler';

const { review, profile, consent } = vi.hoisted(() => ({
  review: {
    getComputedWeeklyReview: vi.fn(),
    getLatestWeeklyReview: vi.fn(),
    getWeeklyReview: vi.fn(),
    generateAndStoreWeeklyReview: vi.fn(),
  },
  profile: vi.fn(),
  consent: vi.fn(),
}));

vi.mock('@sharpit/server/lib/coach/weekly-review', () => review);
vi.mock('@sharpit/server/lib/queries', () => ({ getAthleteProfile: profile }));
vi.mock('@sharpit/server/lib/privacy/consent-store', () => ({
  athleteHasAiProcessingConsent: consent,
  requireAiProcessingConsent: vi.fn(),
}));
vi.mock('@sharpit/server/lib/auth/current-athlete', () => ({
  getCurrentAthleteId: vi.fn().mockResolvedValue('athlete-1'),
}));
vi.mock('@sharpit/server/lib/ai', () => ({ isCoachConfigured: () => true }));
vi.mock('@sharpit/server/lib/ai/coach-trace', () => ({ withCoachTrace: vi.fn() }));
vi.mock('@sharpit/server/lib/rate-limit', () => ({
  checkRateLimit: vi.fn(),
  rateLimitJsonResponse: vi.fn(),
  rateLimiters: {},
}));

const STORED = { id: 'r1', weekStart: '2026-12-07', content: '## Bilan', stats: null };
const COMPUTED = { id: 'computed-2026-12-14', content: '', computedReason: 'pro' };

function latest() {
  return GET(new NextRequest('https://api.sharpit.app/api/v1/coach/weekly-review?latest=1'));
}

beforeEach(() => {
  vi.clearAllMocks();
  review.getLatestWeeklyReview.mockResolvedValue(STORED);
  review.getComputedWeeklyReview.mockResolvedValue(COMPUTED);
  consent.mockResolvedValue(true);
});

describe('weekly review GET (ADR-196)', () => {
  it('gives a Free athlete the week figures without the text', async () => {
    profile.mockResolvedValue({ tier: 'FREE' });

    const body = await (await latest()).json();

    expect(body.review).toEqual(COMPUTED);
    expect(review.getComputedWeeklyReview).toHaveBeenCalledWith(
      'athlete-1',
      expect.any(Date),
      'pro',
    );
    expect(review.getLatestWeeklyReview).not.toHaveBeenCalled();
  });

  it('keeps the written review of a Pro athlete with the AI consent', async () => {
    profile.mockResolvedValue({ tier: 'PRO' });

    const body = await (await latest()).json();

    expect(body.review).toEqual(STORED);
    expect(review.getComputedWeeklyReview).not.toHaveBeenCalled();
  });

  it('computes the figures for a Pro athlete without the AI consent and no review yet', async () => {
    profile.mockResolvedValue({ tier: 'PRO' });
    consent.mockResolvedValue(false);
    review.getLatestWeeklyReview.mockResolvedValue(null);

    await latest();

    expect(review.getComputedWeeklyReview).toHaveBeenCalledWith(
      'athlete-1',
      expect.any(Date),
      'consent',
    );
  });
});
