import { describe, expect, it } from 'vitest';
import { formatFunnelSection, summarizeFunnel } from './product-funnel';

const now = new Date('2026-12-05T12:00:00Z');
const daysAgo = (n: number) => new Date(now.getTime() - n * 24 * 60 * 60 * 1000);
const athlete = (signedUpDaysAgo: number, overrides = {}) => ({
  signedUpAt: daysAgo(signedUpDaysAgo),
  accountCreated: true,
  onboarded: true,
  activitySynced: false,
  planAdded: false,
  paywallViewed: false,
  subscribed: false,
  openedOnDays: [] as number[],
  ...overrides,
});

describe('summarizeFunnel', () => {
  it('counts each step of the journey', () => {
    const funnel = summarizeFunnel(
      [
        athlete(3, {
          activitySynced: true,
          planAdded: true,
          paywallViewed: true,
          subscribed: true,
        }),
        athlete(2, { onboarded: false, accountCreated: false }),
      ],
      now,
    );
    expect(funnel).toMatchObject({
      signedUp: 2,
      accountCreated: 1,
      onboarded: 1,
      activitySynced: 1,
      planAdded: 1,
      paywallViewed: 1,
      subscribed: 1,
    });
  });

  it('reads a return only among athletes signed up long enough ago', () => {
    const funnel = summarizeFunnel(
      [
        athlete(40, { openedOnDays: [0, 8, 31] }),
        athlete(20, { openedOnDays: [0, 2] }),
        athlete(15, { openedOnDays: [9] }),
        // Signed up 5 days ago: the day-7 week has not ended, so it is not counted yet.
        athlete(5, { openedOnDays: [0] }),
      ],
      now,
    );
    expect(funnel.day7).toEqual({ returned: 2, eligible: 3 });
    expect(funnel.day30).toEqual({ returned: 1, eligible: 1 });
  });
});

describe('formatFunnelSection', () => {
  it('says when nobody has been around long enough for a return to show', () => {
    const text = formatFunnelSection(summarizeFunnel([athlete(1)], now));
    expect(text).toContain('- profils démarrés, invités compris : 1 (100 %)');
    expect(text).toContain('- compte créé : 1 (100 %)');
    expect(text).toContain('revenus à J30 : — (personne n’a encore le recul)');
  });
});
