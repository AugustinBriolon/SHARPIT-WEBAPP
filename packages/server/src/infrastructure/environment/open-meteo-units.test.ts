import { describe, expect, it, vi } from 'vitest';
import { createOpenMeteoForecastProvider } from './open-meteo-forecast-provider';
import { createOpenMeteoEnvironmentalProvider } from './open-meteo-provider';

/** Open-Meteo answers in km/h unless told otherwise, and the app reads metres a second. */
describe.each([
  ['forecast', createOpenMeteoForecastProvider],
  ['archive', createOpenMeteoEnvironmentalProvider],
])('the %s provider', (_, create) => {
  it('asks for the wind in the unit the app reads', async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response('{"hourly":{"time":[]}}'));
    const from = new Date('2026-12-28T00:00:00Z');
    await create({ fetchFn }).fetch({
      athleteId: 'a',
      location: { latitude: 48.9, longitude: 2.3 },
      from,
      to: new Date('2026-12-29T00:00:00Z'),
      trainingDayId: '2026-12-28',
    });
    expect(String(fetchFn.mock.calls[0][0])).toContain('wind_speed_unit=ms');
  });
});
