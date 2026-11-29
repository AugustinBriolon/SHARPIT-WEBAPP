import { describe, expect, it } from 'vitest';
import type { EnvironmentalPrediction } from '@sharpit/core/environment';
import { extractSessionWeatherSignals } from './weather-signals';

function hour(data: Record<string, number>): EnvironmentalPrediction {
  return {
    dimension: 'WEATHER',
    payload: { dimension: 'WEATHER', data },
  } as unknown as EnvironmentalPrediction;
}

describe('extractSessionWeatherSignals', () => {
  it('keeps the rain over the window and its likeliest hour', () => {
    const signals = extractSessionWeatherSignals([
      hour({ airTemperatureC: 4, precipitationMm: 0.4, precipitationProbabilityPct: 40 }),
      hour({ airTemperatureC: 6, precipitationMm: 1.1, precipitationProbabilityPct: 75 }),
    ]);
    expect(signals.minTemperatureC).toBe(4);
    expect(signals.maxTemperatureC).toBe(6);
    expect(signals.totalPrecipitationMm).toBeCloseTo(1.5);
    expect(signals.maxPrecipitationMm).toBe(1.1);
    expect(signals.maxPrecipitationProbabilityPct).toBe(75);
  });

  it('says nothing of rain when the forecast holds none', () => {
    const signals = extractSessionWeatherSignals([hour({ airTemperatureC: 4 })]);
    expect(signals.totalPrecipitationMm).toBeNull();
    expect(signals.maxPrecipitationProbabilityPct).toBeNull();
  });
});
