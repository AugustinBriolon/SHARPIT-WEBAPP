const FENCE = '```';

/** The longest run of backticks ending `text` that could still grow into a fence. */
function fenceStart(text: string): string {
  return text.endsWith('``') ? '``' : text.endsWith('`') ? '`' : '';
}

/**
 * Removes fenced code blocks from the coach's answer as it streams. The coach talks to an athlete
 * and never has code to show: a fenced block is a tool call or its data pasted into the prose
 * (seen in production on 2026-12-02, a logged meal written out as JSON). `push` returns what can
 * be shown of each delta; `end` returns what was held back in case it opened a fence. A block the
 * model never closes is dropped whole.
 */
export function createCodeBlockFilter() {
  let insideBlock = false;
  let held = '';
  return {
    push(delta: string): string {
      let rest = held + delta;
      let shown = '';
      for (let at = rest.indexOf(FENCE); at !== -1; at = rest.indexOf(FENCE)) {
        shown += insideBlock ? '' : rest.slice(0, at);
        insideBlock = !insideBlock;
        rest = rest.slice(at + FENCE.length);
      }
      held = fenceStart(rest);
      return insideBlock ? shown : shown + rest.slice(0, rest.length - held.length);
    },
    end(): string {
      const tail = insideBlock ? '' : held;
      held = '';
      return tail;
    },
  };
}
