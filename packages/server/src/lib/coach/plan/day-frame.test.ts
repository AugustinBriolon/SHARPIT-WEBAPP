import { describe, expect, it } from 'vitest';
import type { ActivityStatusStore } from '@sharpit/app/lib/health/activity-status';
import { formatDayFrame } from './day-frame';

const active: ActivityStatusStore = {
  version: 2,
  status: 'active',
  retention: { kind: 'until_modified' },
  travelId: null,
  updatedAt: '2026-12-16T00:00:00.000Z',
};
const base = {
  start: new Date('2026-12-18T00:00:00'),
  days: 7,
  restrictions: [],
  availability: undefined,
  activityStatus: active,
  upcoming: [],
  races: [],
};

describe('formatDayFrame', () => {
  it('writes each day with the trip that covers it, the short one beside the long one', () => {
    const frame = formatDayFrame({
      ...base,
      restrictions: [
        {
          locationLabel: 'Rotterdam',
          startDate: '2026-12-19',
          endDate: '2026-12-19',
          trainingConstraint: 'NONE',
          allowedDisciplines: [],
        },
        {
          locationLabel: 'Angers',
          startDate: '2026-12-21',
          endDate: '2026-12-27',
          trainingConstraint: 'FULL',
          allowedDisciplines: ['RUN', 'STRENGTH', 'MOBILITY'],
        },
      ],
      upcoming: [{ dateIso: '2026-12-18', type: 'Course' }],
    });
    const lines = frame.split('\n').filter((line) => line.startsWith('- '));
    expect(lines).toHaveLength(7);
    expect(lines[0]).toContain('déjà prévu : Course');
    expect(lines[1]).toContain('dayOffset 1 · samedi 19 décembre : AUCUNE SÉANCE (⟦Rotterdam⟧)');
    expect(lines[2]).toMatch(/: libre$/);
    expect(lines[3]).toContain('UNIQUEMENT Course, Musculation / renfo, Mobilité / étirements');
    expect(lines[6]).toContain('Angers');
  });

  it('closes the days of a sickness that has an end, and says the habits of the week', () => {
    const frame = formatDayFrame({
      ...base,
      activityStatus: {
        ...active,
        status: 'sick',
        retention: { kind: 'until_date', untilDate: '2026-12-18' },
      },
      availability: {
        version: 1,
        targetSessionsPerWeek: null,
        availableWeekdays: [0],
        days: { '0': { length: 'long', sports: ['BIKE'] } },
      },
    });
    const lines = frame.split('\n').filter((line) => line.startsWith('- '));
    expect(lines[0]).toContain('AUCUNE SÉANCE (statut déclaré)');
    expect(lines[1]).toMatch(/samedi 19 décembre : jour non déclaré libre, à laisser vide$/);
    expect(lines[2]).toMatch(/dimanche 20 décembre : jour pour une séance longue ; plutôt Vélo$/);
  });

  it('puts what the athlete asked for this week beside the days', () => {
    expect(formatDayFrame({ ...base, focus: 'Week-end libre' })).toMatch(
      /à appliquer à la lettre.*Week-end libre/,
    );
    expect(formatDayFrame(base)).not.toContain('Demande de l');
  });

  it('leaves nothing when two periods share no sport', () => {
    const window = { startDate: '2026-12-18', endDate: '2026-12-18', trainingConstraint: 'FULL' };
    const frame = formatDayFrame({
      ...base,
      days: 1,
      restrictions: [
        { ...window, label: 'A', allowedDisciplines: ['RUN'] },
        { ...window, label: 'B', allowedDisciplines: ['SWIM'] },
      ] as never,
    });
    expect(frame).toContain('AUCUNE SÉANCE (⟦A⟧, ⟦B⟧)');
  });
});
