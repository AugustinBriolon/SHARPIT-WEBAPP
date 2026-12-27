import { beforeEach, describe, expect, it, vi } from 'vitest';

const { home, forecast, kept } = vi.hoisted(() => ({
  home: vi.fn(),
  forecast: vi.fn(),
  kept: new Map<string, unknown>(),
}));
vi.mock('@sharpit/db/client', () => ({ prisma: {} }));
vi.mock('@sharpit/server/lib/queries', () => ({ getHealthEntries: vi.fn() }));
vi.mock('@sharpit/server/lib/geocoding/home-location', () => ({ resolveHomeLocation: home }));
vi.mock('@sharpit/server/lib/planned-session/forecast/forecast-fetch', () => ({
  fetchForecastPredictions: forecast,
}));
vi.mock('@sharpit/server/lib/redis', () => ({
  redis: {
    get: async (key: string) => kept.get(key) ?? null,
    set: async (key: string, value: unknown) => void kept.set(key, value),
  },
}));

import { readRoughDays } from './week-conditions';

const tomorrow = new Date(new Date().setHours(24, 0, 0, 0));
const noon = new Date(tomorrow.getTime() + 12 * 3_600_000);
const storm = {
  targetAt: noon,
  dimension: 'WEATHER',
  payload: { dimension: 'WEATHER', data: { windSpeedMps: 25, airTemperatureC: 12 } },
};

describe('the rough days of a week', () => {
  beforeEach(() => {
    kept.clear();
    forecast.mockReset().mockResolvedValue({ predictions: [storm] });
    home.mockResolvedValue({ latitude: 48.9234, longitude: 2.2561, source: 'profile' });
  });

  it('are read once for a city, whose exact address never leaves', async () => {
    const days = await readRoughDays('a', tomorrow, 7);
    expect(days).toHaveLength(1);
    expect(days[0]).toMatchObject({ run: 1, bike: 1 });
    expect(forecast.mock.calls[0][0].location).toEqual({ latitude: 48.9, longitude: 2.3 });

    expect(await readRoughDays('a', tomorrow, 7)).toEqual(days);
    expect(forecast).toHaveBeenCalledTimes(1);
  });

  it('are none for an athlete whose home is unknown, or when the forecast fails', async () => {
    home.mockResolvedValueOnce({ latitude: 48.9, longitude: 2.3, source: 'default' });
    expect(await readRoughDays('a', tomorrow, 7)).toEqual([]);
    expect(forecast).not.toHaveBeenCalled();

    forecast.mockRejectedValueOnce(new Error('down'));
    expect(await readRoughDays('a', tomorrow, 7)).toEqual([]);
  });
});
