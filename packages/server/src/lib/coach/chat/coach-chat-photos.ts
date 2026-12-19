/**
 * A photo the athlete joins to a coach question (a meal, a sore spot, a watch screen).
 *
 * It travels as an AI SDK file part carrying a data URL, is read by the model for the turn it
 * comes with, and is never stored: a saved thread keeps a `data-photo` marker in its place — the
 * bubble's « Photo » — and the coach's own answer is what later turns know of it. Health-adjacent
 * pictures in a JSON column would weigh ~200 KB a turn and outlive their use.
 */
type LoosePart = { type?: unknown; mediaType?: unknown; url?: unknown; text?: unknown };
type LooseMessage = { role?: unknown; parts?: unknown };

/** One photo a question, two tolerated; ~450 KB of JPEG each once base64-encoded. */
export const COACH_PHOTO_LIMITS = { perMessage: 2, characters: 600_000 } as const;

const PHOTO_MEDIA_TYPES = new Set(['image/jpeg', 'image/png']);

/** What a stored thread keeps where a photo was. */
export const COACH_PHOTO_MARKER = { type: 'data-photo', data: {} } as const;

/** What stands for the words of a question that was only a photo, once the photo is gone. */
export const COACH_PHOTO_ONLY_TEXT = '(photo)';

function partsOf(message: unknown): LoosePart[] {
  const parts = (message as LooseMessage | null)?.parts;
  return Array.isArray(parts) ? (parts as LoosePart[]) : [];
}

function isFilePart(part: LoosePart | null): boolean {
  return part?.type === 'file';
}

/** Any casing: « Image/jpeg » is still a picture whose bytes must not be stored. */
function isImagePart(part: LoosePart | null): boolean {
  return (
    isFilePart(part) &&
    typeof part?.mediaType === 'string' &&
    part.mediaType.toLowerCase().startsWith('image/')
  );
}

function hasWords(parts: LoosePart[]): boolean {
  return parts.some(
    (part) => part?.type === 'text' && typeof part.text === 'string' && part.text.trim() !== '',
  );
}

function withoutPhotoBytesIn(message: unknown): unknown {
  const parts = partsOf(message);
  if (!parts.some(isFilePart)) {
    return message;
  }
  // No file is ever stored: a photo leaves its marker, anything else (a PDF, audio) leaves nothing.
  const kept = parts
    .filter((part) => !isFilePart(part) || isImagePart(part))
    .map((part) => (isFilePart(part) ? COACH_PHOTO_MARKER : part));
  // A user turn with no words left would reach the model empty, which providers refuse.
  const needsWords = (message as LooseMessage).role === 'user' && !hasWords(parts);
  return {
    ...(message as object),
    parts: needsWords ? [...kept, { type: 'text', text: COACH_PHOTO_ONLY_TEXT }] : kept,
  };
}

/** The thread as it is stored: every photo replaced by its marker, every other file dropped. */
export function withoutPhotoBytes(messages: unknown): unknown {
  return Array.isArray(messages) ? messages.map(withoutPhotoBytesIn) : messages;
}

/**
 * The thread as the model reads it: only the question being answered keeps its photos. A client
 * that resends the whole thread would otherwise pay for every earlier picture again.
 */
export function withLatestPhotosOnly(messages: unknown): unknown {
  if (!Array.isArray(messages)) {
    return messages;
  }
  const last = messages.length - 1;
  return messages.map((message, index) =>
    index === last && (message as LooseMessage | null)?.role === 'user'
      ? message
      : withoutPhotoBytesIn(message),
  );
}

/**
 * True when every file the question carries is a photo the model reads: few, small, JPEG or PNG,
 * inline. An allowlist over all file parts, so a PDF, audio, « Image/jpeg » or a remote address is
 * refused, not waved through as « not a photo ».
 */
export function photosAreAcceptable(message: unknown): boolean {
  const files = partsOf(message).filter(isFilePart);
  return (
    files.length <= COACH_PHOTO_LIMITS.perMessage &&
    files.every(
      (file) =>
        typeof file.mediaType === 'string' &&
        PHOTO_MEDIA_TYPES.has(file.mediaType) &&
        typeof file.url === 'string' &&
        file.url.startsWith(`data:${file.mediaType};base64,`) &&
        file.url.length <= COACH_PHOTO_LIMITS.characters,
    )
  );
}

/** True when the question being answered carries a photo (any file part: only photos pass). */
export function hasPhoto(messages: unknown): boolean {
  return Array.isArray(messages) && partsOf(messages.at(-1)).some(isFilePart);
}
