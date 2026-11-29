import type { EnvironmentalPrediction } from '@sharpit/core/environment';
import type { PlannedSessionWeatherSignals } from '@sharpit/core/planned-session/types';
import { readWeatherMeasurements } from '@sharpit/app/lib/activity/weather/activity-weather';

import { isSet } from '@sharpit/shared/value';

function mergeMinTemperature(acc: PlannedSessionWeatherSignals, airTemperatureC: number): number {
  return isSet(acc.minTemperatureC)
    ? Math.min(acc.minTemperatureC, airTemperatureC)
    : airTemperatureC;
}

function mergeWeatherPayload(
  acc: PlannedSessionWeatherSignals,
  payload: NonNullable<ReturnType<typeof readWeatherMeasurements>>,
): PlannedSessionWeatherSignals {
  const maxPrecipitationMm = isSet(payload.precipitationMm)
    ? Math.max(acc.maxPrecipitationMm ?? 0, payload.precipitationMm)
    : acc.maxPrecipitationMm;
  const minTemperatureC = isSet(payload.airTemperatureC)
    ? mergeMinTemperature(acc, payload.airTemperatureC)
    : acc.minTemperatureC;
  const maxWindMps = isSet(payload.windSpeedMps)
    ? Math.max(acc.maxWindMps ?? 0, payload.windSpeedMps)
    : acc.maxWindMps;
  const maxTemperatureC = isSet(payload.airTemperatureC)
    ? Math.max(acc.maxTemperatureC ?? payload.airTemperatureC, payload.airTemperatureC)
    : (acc.maxTemperatureC ?? null);
  const totalPrecipitationMm = isSet(payload.precipitationMm)
    ? (acc.totalPrecipitationMm ?? 0) + payload.precipitationMm
    : (acc.totalPrecipitationMm ?? null);
  const maxPrecipitationProbabilityPct = isSet(payload.precipitationProbabilityPct)
    ? Math.max(acc.maxPrecipitationProbabilityPct ?? 0, payload.precipitationProbabilityPct)
    : (acc.maxPrecipitationProbabilityPct ?? null);
  return {
    maxPrecipitationMm,
    minTemperatureC,
    maxWindMps,
    maxTemperatureC,
    totalPrecipitationMm,
    maxPrecipitationProbabilityPct,
  };
}

export function extractSessionWeatherSignals(
  predictions: EnvironmentalPrediction[],
): PlannedSessionWeatherSignals {
  let signals: PlannedSessionWeatherSignals = {
    maxPrecipitationMm: null,
    minTemperatureC: null,
    maxWindMps: null,
    maxTemperatureC: null,
    totalPrecipitationMm: null,
    maxPrecipitationProbabilityPct: null,
  };

  for (const prediction of predictions) {
    if (prediction.dimension !== 'WEATHER') {
      continue;
    }
    const payload = readWeatherMeasurements(prediction);
    if (!payload) {
      continue;
    }
    signals = mergeWeatherPayload(signals, payload);
  }

  return signals;
}
