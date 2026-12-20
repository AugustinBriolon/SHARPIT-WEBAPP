import { beforeEach, describe, expect, it, vi } from 'vitest';

const reader = vi.hoisted(() => ({ widgetForQuestion: vi.fn() }));
vi.mock('@sharpit/server/lib/coach/chat/widgets/coach-widget-question', () => reader);

import { planCoachWidget } from './coach-widget-plan';

const turn = { question: 'Qu’est-ce que j’ai demain ?', hasPhoto: false, drawsLaidCards: true };

describe('the card of a coach turn', () => {
  beforeEach(() => {
    reader.widgetForQuestion.mockReset().mockReturnValue('weekAhead');
  });

  it('is the one the question calls for', () => {
    expect(planCoachWidget(turn)).toBe('weekAhead');
    expect(reader.widgetForQuestion).toHaveBeenCalledWith(turn.question);
  });

  it('is none on a photo: the picture is the subject', () => {
    expect(planCoachWidget({ ...turn, hasPhoto: true })).toBeNull();
  });

  it('is none for a client that cannot draw a laid card, without reading the question', () => {
    expect(planCoachWidget({ ...turn, drawsLaidCards: false })).toBeNull();
    expect(reader.widgetForQuestion).not.toHaveBeenCalled();
  });
});
