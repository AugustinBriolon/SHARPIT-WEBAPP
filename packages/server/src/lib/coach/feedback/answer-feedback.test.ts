import { beforeEach, describe, expect, it, vi } from 'vitest';

const findFirst = vi.fn();
const upsert = vi.fn();
vi.mock('@sharpit/db/client', () => ({
  prisma: { conversation: { findFirst }, coachAnswerFeedback: { upsert } },
}));

const { assistantAnswerText, coachAnswerFeedbackSchema, recordCoachAnswerFeedback } =
  await import('./answer-feedback');

const messages = [
  { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'Je pousse demain ?' }] },
  {
    id: 'a1',
    role: 'assistant',
    parts: [
      { type: 'text', text: 'Oui, garde le seuil.' },
      { type: 'tool-readRecovery', state: 'output-available' },
      { type: 'text', text: 'Dors bien ce soir.' },
    ],
  },
];

describe('assistantAnswerText', () => {
  it("keeps the answer's text, not its tool calls", () => {
    expect(assistantAnswerText(messages, 'a1')).toBe('Oui, garde le seuil.\nDors bien ce soir.');
  });

  it("never reads an athlete's own message as an answer", () => {
    expect(assistantAnswerText(messages, 'u1')).toBeNull();
    expect(assistantAnswerText(messages, 'missing')).toBeNull();
    expect(assistantAnswerText(null, 'a1')).toBeNull();
  });
});

describe('recordCoachAnswerFeedback', () => {
  beforeEach(() => {
    findFirst.mockReset();
    upsert.mockReset().mockResolvedValue({ id: 'f1' });
  });

  it('keeps the reason and the answer as it was read, once per answer', async () => {
    findFirst.mockResolvedValue({ messages });
    const saved = await recordCoachAnswerFeedback('ath', {
      conversationId: 'c1',
      messageId: 'a1',
      reason: 'STALE_DATA',
    });
    expect(saved).toEqual({ id: 'f1' });
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'c1', athleteId: 'ath' } }),
    );
    const [[call]] = upsert.mock.calls;
    expect(call.where).toEqual({ athleteId_messageId: { athleteId: 'ath', messageId: 'a1' } });
    expect(call.create.answerText).toBe('Oui, garde le seuil.\nDors bien ce soir.');
    expect(call.update.reason).toBe('STALE_DATA');
  });

  it("refuses an answer from someone else's conversation", async () => {
    findFirst.mockResolvedValue(null);
    const saved = await recordCoachAnswerFeedback('ath', {
      conversationId: 'other',
      messageId: 'a1',
      reason: 'TONE',
    });
    expect(saved).toBeNull();
    expect(upsert).not.toHaveBeenCalled();
  });

  it('accepts only the listed reasons', () => {
    const body = { conversationId: 'c1', messageId: 'a1' };
    expect(coachAnswerFeedbackSchema.safeParse({ ...body, reason: 'UNSAFE' }).success).toBe(true);
    expect(coachAnswerFeedbackSchema.safeParse({ ...body, reason: 'BAD' }).success).toBe(false);
  });
});
