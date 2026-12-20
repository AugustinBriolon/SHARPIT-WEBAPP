import { describe, expect, it } from 'vitest';
import type { ModelMessage } from 'ai';
import type { CoachDataCardPart } from '@sharpit/app/lib/coach/chat/cards/coach-data-cards';
import { laidCardAsText, laidCardNote, withLaidCardNote } from './coach-widget-note';

const part: CoachDataCardPart = {
  schemaVersion: 1,
  card: {
    kind: 'targetBand',
    trainingDayId: '2026-12-20',
    band: { low: 8, high: 12, status: 'within' },
    readiness: 66,
  },
  markdown: 'Fenêtre du jour : **8–12**',
};

describe('the note that tells the coach of a laid card', () => {
  it('names the card, carries its figures and keeps the card tools out', () => {
    const note = laidCardNote(part);

    expect(note).toContain("« Cible d'effort »");
    expect(note).toContain('Fenêtre du jour : **8–12**');
    expect(note).toContain("N'appelle pas explainDayScores, explainTargetBand");
  });

  it('rides under the last message of the athlete, whatever its shape', () => {
    const history: ModelMessage[] = [
      { role: 'user', content: 'Bonjour' },
      { role: 'assistant', content: 'Salut' },
      { role: 'user', content: [{ type: 'text', text: 'Jusqu’où pousser ?' }] },
    ];

    const [first, , last] = withLaidCardNote(history, 'NOTE');

    expect(first).toBe(history[0]);
    expect(last).toEqual({
      role: 'user',
      content: [
        { type: 'text', text: 'Jusqu’où pousser ?' },
        { type: 'text', text: 'NOTE' },
      ],
    });
    expect(withLaidCardNote([{ role: 'user', content: 'Seul' }], 'NOTE')[0]!.content).toEqual([
      { type: 'text', text: 'Seul' },
      { type: 'text', text: 'NOTE' },
    ]);
  });

  it('leaves a thread with no message of the athlete as it is', () => {
    const history: ModelMessage[] = [{ role: 'assistant', content: 'Verdict du jour' }];

    expect(withLaidCardNote(history, 'NOTE')).toBe(history);
  });

  it('reads an earlier card back as text, and nothing from a part it cannot trust', () => {
    expect(laidCardAsText(part)).toContain("Carte « Cible d'effort » affichée");
    expect(laidCardAsText(part)).toContain('Fenêtre du jour');
    expect(laidCardAsText({ ...part, schemaVersion: 2 })).toBeUndefined();
    expect(laidCardAsText({ ...part, card: { kind: 'sparkline' } })).toBeUndefined();
    expect(laidCardAsText(null)).toBeUndefined();
  });
});
