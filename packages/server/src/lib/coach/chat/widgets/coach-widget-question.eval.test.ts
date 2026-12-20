import { describe, expect, it } from 'vitest';
import corpus from './data/coach-widget-corpus.json';
import { widgetForQuestion } from './coach-widget-question';

/**
 * The rules against 1,029 athlete messages labelled twice, blind (ADR-220): one model wrote each
 * message with its label, a second labelled the bare messages without seeing the first's answer,
 * and a message stays only where the two agree. `dev` is what the rules were tuned on; `heldout`
 * was never looked at while tuning and is the figure to trust.
 */
type Case = {
  q: string;
  expected: string;
  acceptable: string[];
  slice: string;
  split: string;
};

function score(cases: Case[]) {
  const judged = cases.map((item) => {
    const shown = widgetForQuestion(item.q);
    const right = (shown ?? 'none') === item.expected || item.acceptable.includes(shown ?? 'none');
    return { ...item, shown, right };
  });
  const shown = judged.filter((item) => item.shown !== null);
  const wanted = judged.filter((item) => item.expected !== 'none');
  const unwanted = judged.filter((item) => item.expected === 'none');
  return {
    cases: judged.length,
    /** Of the cards shown, how many are the right one. */
    precision: shown.filter((item) => item.right).length / shown.length,
    /** Of the questions that call for a card, how many get theirs. */
    recall: wanted.filter((item) => item.shown === item.expected).length / wanted.length,
    /** Of the messages that call for none, how many get a card anyway. */
    falseCards: unwanted.filter((item) => !item.right).length / unwanted.length,
    wrong: judged.filter((item) => item.shown !== null && !item.right),
    missed: wanted.filter((item) => item.shown === null && !item.acceptable.includes('none')),
  };
}

const all = corpus as Case[];

describe('the coach card rules on the blind-labelled set', () => {
  it.each(['dev', 'heldout'])(
    '%s: a card shown is the right one, and none rides a request',
    (split) => {
      const result = score(all.filter((item) => item.split === split));
      console.info(
        `[widget-eval] ${split}: ${result.cases} cases · precision ${(result.precision * 100).toFixed(1)} % · recall ${(result.recall * 100).toFixed(1)} % · false cards ${(result.falseCards * 100).toFixed(1)} %`,
      );
      if (process.env.WIDGET_EVAL_DETAILS === split) {
        console.info(JSON.stringify({ wrong: result.wrong, missed: result.missed }, null, 1));
      }

      expect(result.precision).toBeGreaterThanOrEqual(0.97);
      expect(result.falseCards).toBeLessThanOrEqual(0.02);
      expect(result.recall).toBeGreaterThanOrEqual(0.7);
    },
  );

  it('holds enough of every label to mean something', () => {
    const count = (label: string) => all.filter((item) => item.expected === label).length;

    expect(all.length).toBeGreaterThanOrEqual(1000);
    for (const label of [
      'dayScores',
      'targetBand',
      'sleepVsReadiness',
      'trainingLoad',
      'nutritionDay',
      'weekAhead',
    ]) {
      expect(count(label)).toBeGreaterThanOrEqual(40);
    }
    expect(count('none')).toBeGreaterThanOrEqual(500);
  });
});
