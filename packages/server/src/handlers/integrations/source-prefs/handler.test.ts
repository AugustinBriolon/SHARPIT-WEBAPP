import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import {
  legacyDefaultsFromConnected,
  type IntegrationSourcePrefs,
} from '@sharpit/app/lib/integrations/source-prefs';

const store = vi.hoisted(() => ({
  loadConnectedIntegrationIds: vi.fn(),
  loadResolvedSourcePrefs: vi.fn(),
  persistSourcePrefsMutation: vi.fn(),
}));
vi.mock('@sharpit/server/lib/auth/current-athlete', () => ({
  getCurrentAthleteId: vi.fn().mockResolvedValue('athlete'),
}));
vi.mock('@sharpit/server/lib/integrations/source-prefs-store', () => store);

const { PATCH } = await import('./handler');

const patch = (body: unknown) =>
  PATCH(
    new NextRequest('https://api.test/source-prefs', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  );

describe('PATCH source-prefs · setOrder', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    store.loadConnectedIntegrationIds.mockResolvedValue(['garmin', 'strava']);
    store.persistSourcePrefsMutation.mockImplementation(
      async (_: string, mutate: (current: IntegrationSourcePrefs) => IntegrationSourcePrefs) =>
        mutate(legacyDefaultsFromConnected(['garmin', 'strava'])),
    );
  });

  it('saves the whole order at once', async () => {
    const response = await patch({
      action: 'setOrder',
      dataClass: 'activities',
      order: ['strava', 'garmin'],
    });
    expect(response.status).toBe(200);
    const { prefs } = await response.json();
    expect(prefs.classes.activities).toEqual({ primary: 'strava', enabled: ['strava', 'garmin'] });
  });

  it('refuses a source that is not linked', async () => {
    const response = await patch({
      action: 'setOrder',
      dataClass: 'activities',
      order: ['apple-health', 'garmin'],
    });
    expect(response.status).toBe(400);
    expect(store.persistSourcePrefsMutation).not.toHaveBeenCalled();
  });

  it('still takes the changes installed apps send', async () => {
    const response = await patch({
      action: 'setPrimary',
      dataClass: 'activities',
      provider: 'strava',
    });
    const { prefs } = await response.json();
    expect(prefs.classes.activities.primary).toBe('strava');
  });
});
