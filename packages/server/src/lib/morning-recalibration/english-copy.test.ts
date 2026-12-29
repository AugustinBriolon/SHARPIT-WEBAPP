import { describe, expect, it } from 'vitest';
import { impliedPrescription } from '@sharpit/app/lib/planned-session/endurance/session-rewrite';
import { englishDeep } from '@sharpit/server/lib/locale/translate-copy';
import { adaptSession, lengthChoices } from './adapt-session';
import { readBodySignals } from './body-signals';

const FRENCH = /[éèêàùç]|\b(?:séries?|à|au|plus|aucun|durée|charge|cible|blocs|seuil|récup)\b/i;

describe('a morning change in English', () => {
  it('leaves no French in its figures, its summary or its evidence', () => {
    const thresholds = {
      ftpW: 200,
      lthr: null,
      maxHr: null,
      runThresholdPaceSecPerKm: 300,
      swimCssSecPer100m: null,
    };
    const session = {
      type: 'RUN' as const,
      intensity: 'THRESHOLD' as const,
      durationMin: 60,
      load: 80,
      title: 'Run',
      description: null,
      endurancePrescription: impliedPrescription('RUN', 60, 'THRESHOLD'),
    };
    const changes = (['TRIM_WORK', 'EASE', 'REST'] as const).map((lever) => {
      const { summary, changes: rows } = adaptSession(session, lever, thresholds)!;
      return { summary, rows };
    });
    const lengths = (['TRIM_WORK', 'EASE', 'REST'] as const).map((lever) => {
      const choices = lengthChoices(session, lever, thresholds);
      expect(choices.length).toBeGreaterThan(2);
      return choices.map(({ summary }) => summary);
    });
    const nights = Array.from({ length: 35 }, (_, n) => ({
      day: new Date(Date.parse('2026-12-17T00:00:00Z') - n * 86_400_000).toISOString().slice(0, 10),
      hrv: 60 + (n % 10),
      restingHr: 46 + (n % 3),
      sleepMinutes: 450,
    }));
    const evidence = ['FRESH', 'FUNCTIONAL_HIGH', 'ACCUMULATED', 'OVERREACHING_RISK'].map(
      (fatigueLevel, n) =>
        readBodySignals({
          today: '2026-12-17',
          nights,
          fatigueLevel,
          hardDays: n ? ['2026-12-14'] : [],
        }).map(({ label, value, reference }) => ({ label, value, reference })),
    );

    const texts = JSON.stringify(englishDeep({ changes, lengths, evidence }))
      .split('"')
      .filter((text) => FRENCH.test(text));
    expect(texts).toEqual([]);
  });
});
