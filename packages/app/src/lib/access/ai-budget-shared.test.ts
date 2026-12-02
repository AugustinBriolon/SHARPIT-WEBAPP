import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  FREE_DAILY_BUDGET_USD,
  PRO_DAILY_BUDGET_USD,
  formatBudgetRetryEta,
  questionsFor,
} from './ai-budget-shared';
import { PRO_ONLY_PERKS } from './pro-perks';

describe('formatBudgetRetryEta', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows a relative duration in minutes under an hour', () => {
    expect(formatBudgetRetryEta(5 * 60)).toBe('dans 5 min');
    expect(formatBudgetRetryEta(30)).toBe('dans 1 min'); // rounds up, never "dans 0 min"
  });

  it('switches to an absolute local clock time at an hour or more', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-29T14:00:00'));

    // 2h30 from "now" — a relative "dans 2h" would go stale the moment the
    // tab sits open a while; the absolute time does not.
    expect(formatBudgetRetryEta(2.5 * 60 * 60)).toBe('à 16:30');
  });

  it('never dips back into minutes right at the one-hour boundary', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-29T14:00:00'));

    expect(formatBudgetRetryEta(3_600)).toBe('à 15:00');
  });
});

describe('questionsFor', () => {
  it('turns a budget in dollars into whole questions, never below zero', () => {
    expect(questionsFor(FREE_DAILY_BUDGET_USD)).toBe(5);
    expect(questionsFor(PRO_DAILY_BUDGET_USD)).toBe(25);
    expect(questionsFor(PRO_DAILY_BUDGET_USD - 0.05)).toBe(20);
    expect(questionsFor(-0.04)).toBe(0);
  });
});

describe('Pro perks', () => {
  it('sells the coach with the real Pro budget, and no Free coach since ADR-097', () => {
    const perk = PRO_ONLY_PERKS.find((candidate) => candidate.id === 'coach');
    expect(perk?.status).toBe('pro');
    expect(perk?.description).toContain('environ 25 par 24 h');
    expect(PRO_ONLY_PERKS.map((candidate) => candidate.id)).not.toContain('extended-coach');
  });
});
