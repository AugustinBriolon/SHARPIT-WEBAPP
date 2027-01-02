import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './handler';

const { review, profile, consent, week } = vi.hoisted(() => ({
  week: vi.fn(),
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
vi.mock('@sharpit/server/lib/coach/review-week', () => ({ loadReviewWeek: week }));
vi.mock('@sharpit/server/lib/journal/wellness-checkin', () => ({
  todayTrainingDayIdForAthlete: vi.fn().mockResolvedValue('2027-01-02'),
}));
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
  week.mockResolvedValue({ weekStart: '2026-12-07' });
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

describe('the week beside the review (ADR-266)', () => {
  beforeEach(() => profile.mockResolvedValue({ tier: 'PRO' }));

  it('is the one the review speaks of', async () => {
    const body = await (await latest()).json();

    expect(body.week).toEqual({ weekStart: '2026-12-07' });
    expect(week).toHaveBeenCalledWith('athlete-1', '2026-12-07', '2027-01-02');
  });

  it('is the last one over while no review was written', async () => {
    review.getLatestWeeklyReview.mockResolvedValue(null);

    const body = await (await latest()).json();

    expect(body.review).toBeNull();
    expect(week).toHaveBeenCalledWith('athlete-1', '2026-12-26', '2027-01-02');
  });

  it('is the one asked for, even with no review written for it', async () => {
    review.getWeeklyReview.mockResolvedValue(null);

    await GET(
      new NextRequest('https://api.sharpit.app/api/v1/coach/weekly-review?date=2026-11-30'),
    );

    expect(week).toHaveBeenCalledWith('athlete-1', '2026-11-30', '2027-01-02');
  });

  it('never costs the review its text when it cannot be read', async () => {
    week.mockRejectedValue(new Error('database'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const response = await latest();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ review: STORED, week: null });
  });
});
