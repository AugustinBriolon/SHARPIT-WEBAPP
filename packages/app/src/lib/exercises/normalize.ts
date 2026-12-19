const normalizedKeys = new Map<string, string>();

/** Normalize exercise labels for catalog matching (EN + FR Garmin). Pure: each label once. */
export function normalizeExerciseKey(raw: string): string {
  const known = normalizedKeys.get(raw);
  if (known !== undefined) {
    return known;
  }
  if (normalizedKeys.size >= 10_000) {
    normalizedKeys.clear();
  }
  const key = normalizeLabel(raw);
  normalizedKeys.set(raw, key);
  return key;
}

function normalizeLabel(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[_/-]+/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function exerciseTokens(raw: string): string[] {
  return normalizeExerciseKey(raw)
    .split(' ')
    .filter((t) => t.length > 1);
}
