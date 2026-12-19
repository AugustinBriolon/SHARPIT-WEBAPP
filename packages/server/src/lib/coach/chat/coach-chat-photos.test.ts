import { convertToModelMessages } from 'ai';
import { describe, expect, it } from 'vitest';
import {
  COACH_PHOTO_LIMITS,
  COACH_PHOTO_MARKER,
  COACH_PHOTO_ONLY_TEXT,
  hasPhoto,
  photosAreAcceptable,
  withLatestPhotosOnly,
  withoutPhotoBytes,
} from './coach-chat-photos';
import { readCoachChatHistory } from './coach-chat-history';
import { sanitizeConversationMessages } from '../conversations';

const photo = (bytes = 'AAAA', mediaType = 'image/jpeg') => ({
  type: 'file',
  mediaType,
  url: `data:${mediaType};base64,${bytes}`,
});
const text = (value: string) => ({ type: 'text', text: value });
const user = (id: string, ...parts: unknown[]) => ({ id, role: 'user', parts });
const coach = (id: string, value: string) => ({ id, role: 'assistant', parts: [text(value)] });

describe('withoutPhotoBytes', () => {
  it('keeps a marker where the photo was and the words beside it', () => {
    const [stored] = withoutPhotoBytes([user('u1', photo(), text('Mon repas'))]) as [
      { parts: unknown[] },
    ];
    expect(stored.parts).toEqual([COACH_PHOTO_MARKER, text('Mon repas')]);
  });

  it('gives words to a question that was only a photo', () => {
    const [stored] = withoutPhotoBytes([user('u1', photo())]) as [{ parts: unknown[] }];
    expect(stored.parts).toEqual([COACH_PHOTO_MARKER, text(COACH_PHOTO_ONLY_TEXT)]);
  });

  it('leaves a thread without photos untouched, by identity', () => {
    const thread = [user('u1', text('Salut')), coach('a1', 'Bonjour')];
    const stored = withoutPhotoBytes(thread) as unknown[];
    expect(stored[0]).toBe(thread[0]);
    expect(stored[1]).toBe(thread[1]);
  });

  it('drops a file that is not a picture and keeps a marker for any casing of image', () => {
    const [stored] = withoutPhotoBytes([
      user('u1', photo('AAAA', 'application/pdf'), photo('AAAA', 'Image/JPEG'), text('Mon bilan')),
    ]) as [{ parts: unknown[] }];
    expect(stored.parts).toEqual([COACH_PHOTO_MARKER, text('Mon bilan')]);
  });

  it('never lets a byte of any file through, whatever the thread', () => {
    const secret = 'c2VjcmV0LXBob3RvLWJ5dGVz';
    const mediaTypes = [
      'image/jpeg',
      'image/png',
      'Image/jpeg',
      'IMAGE/PNG',
      'application/pdf',
      'audio/mpeg',
      'video/mp4',
      'text/plain',
    ];
    const anyFile = () => photo(secret, mediaTypes[Math.floor(Math.random() * mediaTypes.length)]);
    for (let run = 0; run < 2_000; run += 1) {
      const thread = Array.from({ length: 1 + Math.floor(Math.random() * 8) }, (_, index) =>
        Math.random() < 0.5
          ? user(
              `u${index}`,
              ...(Math.random() < 0.7 ? [anyFile()] : []),
              ...(Math.random() < 0.3 ? [anyFile()] : []),
              text(`q${index}`),
            )
          : coach(`a${index}`, `r${index}`),
      );
      const stored = JSON.stringify(withoutPhotoBytes(thread));
      expect(stored).not.toContain(secret);
      expect(stored).not.toContain('"type":"file"');
      expect(JSON.stringify(sanitizeConversationMessages(thread))).not.toContain(secret);
    }
  });
});

describe('withLatestPhotosOnly', () => {
  it('keeps the photo of the question being answered and drops the earlier ones', () => {
    const thread = [
      user('u1', photo('OLD1'), text('Avant')),
      coach('a1', 'Vu'),
      user('u2', photo('NEW1'), text('Et là ?')),
    ];
    const kept = JSON.stringify(withLatestPhotosOnly(thread));
    expect(kept).not.toContain('OLD1');
    expect(kept).toContain('NEW1');
  });

  it('drops every photo when the thread ends on the coach', () => {
    const thread = [user('u1', photo('OLD1'), text('Avant')), coach('a1', 'Vu')];
    expect(JSON.stringify(withLatestPhotosOnly(thread))).not.toContain('OLD1');
  });
});

describe('photosAreAcceptable', () => {
  it('accepts a question without a photo, and one or two small JPEG or PNG', () => {
    expect(photosAreAcceptable(user('u1', text('Salut')))).toBe(true);
    expect(photosAreAcceptable(user('u1', photo(), photo('BBBB', 'image/png')))).toBe(true);
  });

  it('refuses a third photo, an oversized one, another kind, and a remote address', () => {
    expect(photosAreAcceptable(user('u1', photo(), photo(), photo()))).toBe(false);
    expect(photosAreAcceptable(user('u1', photo('A'.repeat(COACH_PHOTO_LIMITS.characters))))).toBe(
      false,
    );
    expect(photosAreAcceptable(user('u1', photo('AAAA', 'image/svg+xml')))).toBe(false);
    expect(
      photosAreAcceptable(
        user('u1', { type: 'file', mediaType: 'image/jpeg', url: 'https://example.com/a.jpg' }),
      ),
    ).toBe(false);
  });

  it('refuses any file that is not an accepted photo, whatever it calls itself', () => {
    const file = (mediaType: unknown, url: unknown = `data:${String(mediaType)};base64,AAAA`) =>
      user('u1', { type: 'file', mediaType, url }, text('Regarde'));
    for (const mediaType of ['application/pdf', 'audio/mpeg', 'video/mp4', 'Image/jpeg', '']) {
      expect(photosAreAcceptable(file(mediaType)), mediaType).toBe(false);
    }
    expect(photosAreAcceptable(file(undefined))).toBe(false);
    expect(photosAreAcceptable(file('image/jpeg', 'data:image/png;base64,AAAA'))).toBe(false);
    // A PDF beside a good photo refuses the whole question.
    expect(photosAreAcceptable(user('u1', photo(), photo('AAAA', 'application/pdf')))).toBe(false);
  });
});

describe('readCoachChatHistory · photos', () => {
  const none = async () => null;

  it('reads a question with its photo, beyond the words limit', async () => {
    const big = 'A'.repeat(400_000);
    const history = await readCoachChatHistory(
      { messages: [user('u1', photo(big), text('Mon repas'))] },
      none,
    );
    expect(history.ok).toBe(true);
    expect(history.ok && hasPhoto(history.messages)).toBe(true);
  });

  it('refuses a question whose photo is too large', async () => {
    const huge = 'A'.repeat(COACH_PHOTO_LIMITS.characters);
    const history = await readCoachChatHistory(
      { messages: [user('u1', photo(huge), text('x'))] },
      none,
    );
    expect(history).toEqual({ ok: false, reason: 'too-large' });
  });

  it('refuses a question that carries a file other than a photo', async () => {
    const pdf = photo('AAAA', 'application/pdf');
    expect(await readCoachChatHistory({ messages: [user('u1', pdf, text('x'))] }, none)).toEqual({
      ok: false,
      reason: 'too-large',
    });
    expect(
      await readCoachChatHistory(
        { conversationId: 'c1', message: user('u1', pdf) },
        async () => [],
      ),
    ).toEqual({ ok: false, reason: 'too-large' });
  });

  it('adds the photo question to a stored thread that kept only markers', async () => {
    const stored = withoutPhotoBytes([
      user('u1', photo('OLD1'), text('Avant')),
      coach('a1', 'Vu'),
    ]) as unknown[];
    const history = await readCoachChatHistory(
      { conversationId: 'c1', message: user('u2', photo('NEW1'), text('Et là ?')) },
      async () => stored,
    );
    expect(history.ok).toBe(true);
    const sent = JSON.stringify(history.ok ? history.messages : null);
    expect(sent).toContain('NEW1');
    expect(sent).not.toContain('OLD1');
    // The marker validates: the stored turns are still there for the model to read.
    expect(history.ok && history.messages.length).toBe(3);
  });

  it('reaches the model as an image for this turn, and as words alone afterwards', async () => {
    const history = await readCoachChatHistory(
      { messages: [user('u1', photo('NEW1'), text('Mon repas'))] },
      none,
    );
    const model = await convertToModelMessages(history.ok ? history.messages : []);
    expect(JSON.stringify(model[0]?.content)).toContain('"type":"file"');
    const later = await readCoachChatHistory(
      {
        messages: [
          ...(withoutPhotoBytes([user('u1', photo('OLD1'))]) as unknown[]),
          coach('a1', 'Vu'),
          user('u2', text('Et ?')),
        ],
      },
      none,
    );
    const laterModel = await convertToModelMessages(later.ok ? later.messages : []);
    expect(laterModel[0]?.content).toEqual([{ type: 'text', text: COACH_PHOTO_ONLY_TEXT }]);
  });
});
