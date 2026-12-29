import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  conversation: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
}));
vi.mock('@sharpit/db/client', () => ({ prisma: db }));

const {
  COACH_INBOX_TITLE,
  buildInboxMessage,
  coachInboxStatus,
  inboxMetadataOf,
  keepInboxMessages,
  postToCoachInbox,
} = await import('./coach-inbox');

const NOW = new Date('2026-11-30T06:00:00.000Z');
const missed = {
  kind: 'missed' as const,
  key: 'missed:2026-11-29',
  text: 'Dommage pour hier. Ta course seuil n’a pas eu lieu.',
  action: { label: 'Rattraper ma semaine', url: '/plan/catch-up' },
};

describe('the inbox message', () => {
  it('is a coach message carrying its kind, key, time and action', () => {
    const message = buildInboxMessage(missed, NOW);
    expect(message).toMatchObject({
      role: 'assistant',
      parts: [{ type: 'text', text: missed.text }],
      metadata: {
        inbox: {
          kind: 'missed',
          key: 'missed:2026-11-29',
          at: NOW.toISOString(),
          action: missed.action,
        },
      },
    });
    expect(message.id).toMatch(/^inbox-/);
    expect(inboxMetadataOf(message)?.key).toBe('missed:2026-11-29');
  });

  it('is told from any other message', () => {
    expect(inboxMetadataOf({ role: 'user', parts: [] })).toBeNull();
    expect(inboxMetadataOf({ metadata: { inbox: { kind: 'missed' } } })).toBeNull();
    expect(inboxMetadataOf(null)).toBeNull();
  });
});

describe('postToCoachInbox', () => {
  beforeEach(() => vi.clearAllMocks());

  it('creates the inbox with its first message', async () => {
    db.$queryRaw.mockResolvedValue([]);
    expect(await postToCoachInbox('a1', missed, NOW)).toBe('posted');
    expect(db.conversation.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        athleteId: 'a1',
        title: COACH_INBOX_TITLE,
        messages: [expect.objectContaining({ role: 'assistant' })],
      }),
    });
  });

  it('adds to the inbox it finds, once per key', async () => {
    const first = buildInboxMessage(missed, NOW);
    db.$queryRaw.mockResolvedValue([{ id: 'c1' }]);
    db.conversation.findUnique.mockResolvedValue({ id: 'c1', messages: [first] });

    expect(await postToCoachInbox('a1', missed, NOW)).toBe('duplicate');
    expect(db.conversation.update).not.toHaveBeenCalled();

    const weekly = {
      kind: 'weekly' as const,
      key: 'weekly:2026-11-23',
      text: 'Bilan.',
      action: null,
    };
    expect(await postToCoachInbox('a1', weekly, NOW)).toBe('posted');
    expect(db.conversation.update).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: {
        messages: [first, expect.objectContaining({ parts: [{ type: 'text', text: 'Bilan.' }] })],
      },
    });
  });

  it('never throws: a push does not fail because its message could not be kept', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    db.$queryRaw.mockRejectedValue(new Error('db down'));
    expect(await postToCoachInbox('a1', missed, NOW)).toBe('failed');
  });
});

describe('coachInboxStatus', () => {
  beforeEach(() => vi.clearAllMocks());

  it('no longer counts a morning proposal once its day is over', async () => {
    const morning = (day: string) =>
      buildInboxMessage(
        { kind: 'morning', key: `morning:${day}`, text: 'Verdict du jour', action: null },
        new Date(`${day}T08:00:00.000Z`),
      );
    db.$queryRaw.mockResolvedValue([{ id: 'c1' }]);
    db.conversation.findUnique.mockResolvedValue({
      id: 'c1',
      messages: [morning('2026-12-02'), buildInboxMessage(missed, NOW), morning('2026-12-03')],
    });
    expect(await coachInboxStatus('a1', '2026-12-03')).toEqual({
      conversationId: 'c1',
      recent: ['2026-12-03T08:00:00.000Z', NOW.toISOString()],
      kinds: ['morning', 'missed'],
    });
  });

  it('lists when the coach’s messages arrived, newest first, the athlete’s left out', async () => {
    db.$queryRaw.mockResolvedValue([{ id: 'c1' }]);
    db.conversation.findUnique.mockResolvedValue({
      id: 'c1',
      messages: [
        buildInboxMessage(missed, new Date('2026-11-29T06:00:00.000Z')),
        { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'Ok' }] },
        buildInboxMessage({ ...missed, key: 'k2' }, NOW),
      ],
    });
    expect(await coachInboxStatus('a1', '2026-11-30')).toEqual({
      conversationId: 'c1',
      recent: ['2026-11-30T06:00:00.000Z', '2026-11-29T06:00:00.000Z'],
      kinds: ['missed', 'missed'],
    });
  });

  it('is empty without an inbox', async () => {
    db.$queryRaw.mockResolvedValue([]);
    expect(await coachInboxStatus('a1', '2026-11-30')).toEqual({
      conversationId: null,
      recent: [],
      kinds: [],
    });
  });
});

describe('keepInboxMessages', () => {
  it('keeps a coach message the client’s copy does not have yet', () => {
    const inbox = buildInboxMessage(missed, NOW);
    const user = { id: 'u1', role: 'user', parts: [] };
    expect(keepInboxMessages([user, inbox], [user])).toEqual([user, inbox]);
    expect(keepInboxMessages([user, inbox], [user, inbox])).toEqual([user, inbox]);
  });

  it('never brings back a message of the athlete’s the client removed', () => {
    const user = { id: 'u1', role: 'user', parts: [] };
    expect(keepInboxMessages([user], [])).toEqual([]);
  });
});
