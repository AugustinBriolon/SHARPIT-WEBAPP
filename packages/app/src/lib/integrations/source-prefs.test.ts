import { describe, expect, it } from 'vitest';
import {
  disableProviderForClass,
  enableProviderForClass,
  emptySourcePrefs,
  isProviderEnabledForClass,
  legacyDefaultsFromConnected,
  parseSourcePrefs,
  removeProviderEverywhere,
  resolveSourcePrefs,
  setPrimaryForClass,
  outranks,
  setOrderForClass,
} from './source-prefs';

describe('source-prefs', () => {
  it('legacy defaults enable all classes a connected Garmin covers', () => {
    const prefs = legacyDefaultsFromConnected(['garmin']);
    expect(prefs.classes.activities).toEqual({ primary: 'garmin', enabled: ['garmin'] });
    expect(prefs.classes.wearable_health).toEqual({ primary: 'garmin', enabled: ['garmin'] });
    expect(prefs.classes.body.enabled).toEqual([]);
  });

  it('legacy body prefers Withings over Renpho', () => {
    const prefs = legacyDefaultsFromConnected(['renpho', 'withings']);
    expect(prefs.classes.body.primary).toBe('withings');
    expect(prefs.classes.body.enabled).toEqual(['withings', 'renpho']);
  });

  it('enableProviderForClass activates only that class', () => {
    let prefs = emptySourcePrefs();
    prefs = enableProviderForClass(prefs, 'activities', 'garmin');
    expect(prefs.classes.activities).toEqual({ primary: 'garmin', enabled: ['garmin'] });
    expect(prefs.classes.wearable_health.enabled).toEqual([]);
    expect(isProviderEnabledForClass(prefs, 'wearable_health', 'garmin')).toBe(false);
  });

  it('enableProviderForAllCoveredClasses enables every class Garmin covers', async () => {
    const { enableProviderForAllCoveredClasses } = await import('./source-prefs');
    let prefs = emptySourcePrefs();
    prefs = enableProviderForAllCoveredClasses(prefs, 'garmin');
    expect(prefs.classes.activities.enabled).toContain('garmin');
    expect(prefs.classes.wearable_health.enabled).toContain('garmin');
  });

  it('disable primary promotes the next enabled provider', () => {
    let prefs = emptySourcePrefs();
    prefs = enableProviderForClass(prefs, 'activities', 'garmin');
    prefs = enableProviderForClass(prefs, 'activities', 'strava');
    prefs = setPrimaryForClass(prefs, 'activities', 'garmin');
    prefs = disableProviderForClass(prefs, 'activities', 'garmin');
    expect(prefs.classes.activities).toEqual({ primary: 'strava', enabled: ['strava'] });
  });

  it('setPrimaryForClass adds provider to enabled if missing', () => {
    let prefs = emptySourcePrefs();
    prefs = setPrimaryForClass(prefs, 'body', 'withings');
    expect(prefs.classes.body).toEqual({ primary: 'withings', enabled: ['withings'] });
  });

  it('removeProviderEverywhere clears all classes', () => {
    let prefs = emptySourcePrefs();
    prefs = enableProviderForClass(prefs, 'activities', 'garmin');
    prefs = enableProviderForClass(prefs, 'wearable_health', 'garmin');
    prefs = removeProviderEverywhere(prefs, 'garmin');
    expect(prefs.classes.activities.enabled).toEqual([]);
    expect(prefs.classes.wearable_health.enabled).toEqual([]);
  });

  it('resolveSourcePrefs falls back to legacy when raw is null', () => {
    const prefs = resolveSourcePrefs(null, ['strava', 'withings']);
    expect(prefs.classes.activities.primary).toBe('strava');
    expect(prefs.classes.body.primary).toBe('withings');
  });

  it('legacy calendar prefers Google over Apple Calendar', () => {
    const prefs = legacyDefaultsFromConnected(['google', 'apple-calendar']);
    expect(prefs.classes.calendar).toEqual({
      primary: 'google',
      enabled: ['google', 'apple-calendar'],
    });
  });

  it('legacy nutrition prefers Sharpit then Apple Santé', () => {
    const prefs = legacyDefaultsFromConnected(['sharpit', 'apple-health']);
    expect(prefs.classes.nutrition).toEqual({
      primary: 'sharpit',
      enabled: ['sharpit', 'apple-health'],
    });
  });

  it('parseSourcePrefs rejects invalid shapes', () => {
    expect(parseSourcePrefs({})).toBeNull();
    expect(parseSourcePrefs({ version: 2, classes: {} })).toBeNull();
  });

  it('resolveSourcePrefs drops disconnected providers', () => {
    const raw = {
      version: 1,
      classes: {
        activities: { primary: 'garmin', enabled: ['garmin', 'strava'] },
        wearable_health: { primary: null, enabled: [] },
        body: { primary: null, enabled: [] },
        nutrition: { primary: null, enabled: [] },
        calendar: { primary: null, enabled: [] },
      },
    };
    const prefs = resolveSourcePrefs(raw, ['strava']);
    expect(prefs.classes.activities).toEqual({ primary: 'strava', enabled: ['strava'] });
  });

  it('puts the primary of a slot saved before the order first', () => {
    const prefs = resolveSourcePrefs(
      {
        version: 1,
        classes: {
          activities: { primary: 'strava', enabled: ['garmin', 'strava', 'apple-health'] },
        },
      },
      ['garmin', 'strava', 'apple-health'],
    );
    expect(prefs.classes.activities).toEqual({
      primary: 'strava',
      enabled: ['strava', 'garmin', 'apple-health'],
    });
  });

  it('keeps a whole order, its head as the primary, and drops who is left out', () => {
    const start = legacyDefaultsFromConnected(['garmin', 'strava', 'apple-health']);
    const prefs = setOrderForClass(start, 'activities', ['apple-health', 'garmin', 'withings']);
    expect(prefs.classes.activities).toEqual({
      primary: 'apple-health',
      enabled: ['apple-health', 'garmin'],
    });
    expect(setOrderForClass(prefs, 'activities', []).classes.activities).toEqual({
      primary: null,
      enabled: [],
    });
  });

  it('moves a new primary to the head without shuffling the others', () => {
    const start = setOrderForClass(
      legacyDefaultsFromConnected(['garmin', 'strava', 'apple-health']),
      'activities',
      ['garmin', 'apple-health', 'strava'],
    );
    expect(setPrimaryForClass(start, 'activities', 'strava').classes.activities.enabled).toEqual([
      'strava',
      'garmin',
      'apple-health',
    ]);
  });

  it('gives way to who comes before, and never leads when it is not read', () => {
    const prefs = setOrderForClass(emptySourcePrefs(), 'activities', ['strava', 'garmin']);
    expect(outranks(prefs, 'activities', 'strava', ['garmin'])).toBe(true);
    expect(outranks(prefs, 'activities', 'garmin', ['strava'])).toBe(false);
    expect(outranks(prefs, 'activities', 'garmin', ['apple-health'])).toBe(true);
    expect(outranks(prefs, 'activities', 'apple-health', [])).toBe(false);
  });
});
