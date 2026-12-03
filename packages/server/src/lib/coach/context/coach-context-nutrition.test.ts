import { describe, expect, it } from 'vitest';
import {
  COACH_CONTEXT_SECTIONS,
  formatHiddenFeaturesLine,
  formatNutritionSection,
} from './coach-context-format';
import { DEFAULT_FEATURE_PREFS } from '../../features/feature-prefs';
import { classifyCoachIntent, coachRequestScope, withoutTool } from '../chat/coach-request-scope';

describe('the coach reads what the athlete logged eating', () => {
  it('writes the day so far, and nothing without a log', () => {
    expect(formatNutritionSection({ calories: 1850, protein: 110, carbs: 210, fat: 60 })).toEqual([
      '\n## Nutrition du jour\n1850 kcal · 110 g protéines · 210 g glucides · 60 g lipides (journal à ce stade de la journée).',
    ]);
    expect(formatNutritionSection(null)).toEqual([]);
  });

  it('is a context section, read by a nutrition question', () => {
    expect(COACH_CONTEXT_SECTIONS).toContain('nutrition');
    const intent = classifyCoachIntent({ lastUserText: 'combien de protéines je dois manger ?' });
    expect(intent).toBe('nutrition');
    expect(coachRequestScope(intent).sections?.has('nutrition')).toBe(true);
  });

  it('says nothing of a part the athlete hid, and cannot log food then', () => {
    expect(formatHiddenFeaturesLine(DEFAULT_FEATURE_PREFS)).toEqual([]);
    const [line] = formatHiddenFeaturesLine({
      ...DEFAULT_FEATURE_PREFS,
      nutrition: false,
      journal: false,
    });
    expect(line).toContain('la nutrition');
    expect(line).toContain('le journal');
    expect(line).not.toContain('la santé');
    const all = ['listPlannedSessions', 'logFoods'] as const;
    expect(withoutTool(coachRequestScope('nutrition'), 'logFoods', all).tools).not.toContain(
      'logFoods',
    );
    expect(withoutTool(coachRequestScope('general'), 'logFoods', all).tools).toEqual([
      'listPlannedSessions',
    ]);
  });
});
