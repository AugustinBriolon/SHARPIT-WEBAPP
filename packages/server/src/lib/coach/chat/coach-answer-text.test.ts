import { describe, expect, it } from 'vitest';
import { createCodeBlockFilter } from './coach-answer-text';

/** The answer as the athlete reads it, whatever way the model's stream was cut into deltas. */
function read(deltas: string[]): string {
  const filter = createCodeBlockFilter();
  return deltas.map((delta) => filter.push(delta)).join('') + filter.end();
}

describe('createCodeBlockFilter', () => {
  // Prod, 2026-12-02: a breakfast was logged through logFoods and the answer also pasted the
  // call as a ```json block, between two sentences.
  const answer =
    'Je vais ajouter cela à ton journal.\n\n```json\n{\n "meal": "BREAKFAST"\n}\n```\n\nC\'est enregistré.';
  const clean = "Je vais ajouter cela à ton journal.\n\n\n\nC'est enregistré.";

  it('drops a fenced block and keeps the sentences around it', () => {
    expect(read([answer])).toBe(clean);
  });

  it('gives the same text when the fence is split across deltas', () => {
    for (let cut = 1; cut < answer.length; cut += 1) {
      expect(read([answer.slice(0, cut), answer.slice(cut)])).toBe(clean);
    }
    expect(read([...answer])).toBe(clean);
  });

  it('leaves an answer without a fence untouched, single backticks included', () => {
    expect(read(['Ta séance `Footing` est à ', '45 min.'])).toBe(
      'Ta séance `Footing` est à 45 min.',
    );
  });

  it('drops a block the model never closed', () => {
    expect(read(['Voici.\n```json\n{ "a": 1 }'])).toBe('Voici.\n');
  });

  it('keeps trailing backticks that never became a fence', () => {
    expect(read(['fin ``'])).toBe('fin ``');
  });
});
