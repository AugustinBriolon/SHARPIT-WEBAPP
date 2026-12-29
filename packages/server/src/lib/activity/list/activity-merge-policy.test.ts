import { describe, expect, it } from 'vitest';
import { resolveSourcePrefs, setOrderForClass } from '@sharpit/app/lib/integrations/source-prefs';
import { activityMergePatch, leadsActivity, type ActivityProvider } from './activity-merge-policy';

const ALWAYS = ['garminId', 'source', 'sport', 'measures'];

function ranking(...order: ActivityProvider[]) {
  const prefs = resolveSourcePrefs(null, ['garmin', 'strava', 'apple-health']);
  return setOrderForClass(prefs, 'activities', order);
}

const row = (source: string, ids: { garminId?: string; stravaId?: string } = {}) => ({
  source,
  garminId: ids.garminId ?? null,
  stravaId: ids.stravaId ?? null,
});

const ENRICHMENT = {
  garminId: '42',
  source: 'garmin+strava',
  title: 'Course à pied matinale',
  duration: 3600,
  load: 80,
  rpe: 6,
  feeling: 'good',
  notes: 'Montre',
};

describe('leadsActivity', () => {
  it('follows the order down to the last place, not only its head', () => {
    const prefs = ranking('strava', 'garmin', 'apple-health');
    expect(leadsActivity(prefs, 'garmin', row('apple-health'))).toBe(true);
    expect(leadsActivity(prefs, 'garmin', row('strava', { stravaId: '7' }))).toBe(false);
    expect(leadsActivity(prefs, 'garmin', row('strava+apple-health', { stravaId: '7' }))).toBe(
      false,
    );
    expect(leadsActivity(prefs, 'apple-health', row('garmin', { garminId: '4' }))).toBe(false);
  });

  it('lets Apple Health lead once it is ranked first', () => {
    const prefs = ranking('apple-health', 'garmin');
    expect(leadsActivity(prefs, 'apple-health', row('garmin', { garminId: '4' }))).toBe(true);
    expect(leadsActivity(prefs, 'garmin', row('apple-health'))).toBe(false);
  });

  it('keeps Garmin first for an athlete who never chose', () => {
    const prefs = resolveSourcePrefs(null, ['strava', 'apple-health', 'garmin']);
    expect(leadsActivity(prefs, 'garmin', row('both', { stravaId: '7' }))).toBe(true);
  });

  it('gives way to nobody on a session it is alone to know', () => {
    expect(leadsActivity(ranking('strava', 'garmin'), 'garmin', row('garmin'))).toBe(true);
  });
});

describe('activityMergePatch', () => {
  it('leading, replaces the measures but keeps what the athlete wrote', () => {
    const patch = activityMergePatch(
      { title: 'Footing du lac', duration: 3500, load: 70, rpe: 8, feeling: null, notes: null },
      ENRICHMENT,
      true,
      ALWAYS,
    );
    expect(patch).toMatchObject({ garminId: '42', duration: 3600, load: 80 });
    expect(patch).not.toHaveProperty('title');
    expect(patch).not.toHaveProperty('rpe');
    expect(patch).toMatchObject({ feeling: 'good', notes: 'Montre' });
  });

  it('behind another primary, only fills the blanks', () => {
    const patch = activityMergePatch(
      { title: 'Footing du lac', duration: 3500, load: null, rpe: null },
      ENRICHMENT,
      false,
      ALWAYS,
    );
    expect(patch).toMatchObject({ garminId: '42', source: 'garmin+strava', load: 80, rpe: 6 });
    expect(patch).not.toHaveProperty('duration');
    expect(patch).not.toHaveProperty('title');
  });

  it('leading, never blanks a measure it does not have', () => {
    const patch = activityMergePatch(
      { runMetrics: { avgHr: 150 } },
      { runMetrics: { upsert: { create: {}, update: { avgHr: null, distanceM: 8000 } } } } as never,
      true,
      ALWAYS,
    );
    expect(patch.runMetrics).toEqual({ upsert: { create: {}, update: { distanceM: 8000 } } });
  });
});
