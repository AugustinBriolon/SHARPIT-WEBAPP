import type { ModelMessage } from 'ai';
import { describe, expect, it } from 'vitest';
import { INBOX_OPENING_TURN, inboxSafeHistory } from './coach-inbox-history';

describe('inboxSafeHistory', () => {
  it('opens an inbox thread on a user turn and joins the coach’s messages in a row', () => {
    const history: ModelMessage[] = [
      { role: 'assistant', content: [{ type: 'text', text: 'Dommage pour hier.' }] },
      { role: 'assistant', content: 'Ta semaine en revue est prête.' },
      { role: 'user', content: 'Je n’ai que 4 h cette semaine.' },
    ];
    expect(inboxSafeHistory(history)).toEqual([
      { role: 'user', content: INBOX_OPENING_TURN },
      {
        role: 'assistant',
        content: [
          { type: 'text', text: 'Dommage pour hier.' },
          { type: 'text', text: 'Ta semaine en revue est prête.' },
        ],
      },
      { role: 'user', content: 'Je n’ai que 4 h cette semaine.' },
    ]);
  });

  it('leaves an ordinary thread as it is', () => {
    const history: ModelMessage[] = [
      { role: 'user', content: 'Que faire demain ?' },
      { role: 'assistant', content: 'Un footing.' },
    ];
    expect(inboxSafeHistory(history)).toEqual(history);
  });
});
