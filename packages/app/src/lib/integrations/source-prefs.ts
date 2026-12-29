import type { IntegrationId } from '@sharpit/app/lib/integrations/shared/client-sync';
import {
  DATA_CLASSES,
  type DataClassId,
  providerCoversClass,
  PROVIDER_CATALOG,
} from '@sharpit/app/lib/integrations/provider-catalog';

export type ClassSourcePrefs = {
  /** Always `enabled[0]`: kept for the clients that read it. */
  primary: IntegrationId | null;
  /** The sources read for the class, ranked: each one gives way to those before it (ADR-247). */
  enabled: IntegrationId[];
};

/** A slot written before the order meant anything only named its primary: that one goes first. */
function ranked(
  primary: IntegrationId | null | undefined,
  enabled: IntegrationId[],
): ClassSourcePrefs {
  const unique = [...new Set(enabled)];
  const order =
    primary && unique.includes(primary)
      ? [primary, ...unique.filter((id) => id !== primary)]
      : unique;
  return { primary: order[0] ?? null, enabled: order };
}

export type IntegrationSourcePrefs = {
  version: 1;
  classes: Record<DataClassId, ClassSourcePrefs>;
};

function emptyClassPrefs(): ClassSourcePrefs {
  return { primary: null, enabled: [] };
}

export function emptySourcePrefs(): IntegrationSourcePrefs {
  const classes = Object.fromEntries(
    DATA_CLASSES.map((classDef) => [classDef.id, emptyClassPrefs()]),
  ) as Record<DataClassId, ClassSourcePrefs>;
  return { version: 1, classes };
}

/** Legacy defaults when prefs were never set: connected providers feed every class they cover. */
export function legacyDefaultsFromConnected(
  connected: readonly IntegrationId[],
): IntegrationSourcePrefs {
  const prefs = emptySourcePrefs();

  for (const classDef of DATA_CLASSES) {
    const enabled = connected.filter((id) => providerCoversClass(id, classDef.id));
    prefs.classes[classDef.id] = ranked(pickDefaultPrimary(classDef.id, enabled), enabled);
  }
  return prefs;
}

const CLASS_PRIMARY_PREFERENCE: Partial<Record<DataClassId, IntegrationId[]>> = {
  activities: ['garmin', 'strava', 'apple-health'],
  wearable_health: ['garmin', 'apple-health'],
  body: ['withings', 'renpho', 'apple-health'],
  nutrition: ['sharpit', 'apple-health'],
  calendar: ['google', 'apple-calendar'],
};

function pickDefaultPrimary(classId: DataClassId, enabled: IntegrationId[]): IntegrationId | null {
  if (enabled.length === 0) {
    return null;
  }
  const preferences = CLASS_PRIMARY_PREFERENCE[classId];
  if (preferences) {
    const match = preferences.find((id) => enabled.includes(id));
    if (match) {
      return match;
    }
  }
  return enabled[0] ?? null;
}

function parseEnabledProviders(entry: Record<string, unknown>): IntegrationId[] {
  if (!Array.isArray(entry.enabled)) {
    return [];
  }
  return entry.enabled.filter((id): id is IntegrationId => typeof id === 'string');
}

function parseClassPrimary(
  entry: Record<string, unknown>,
  enabled: IntegrationId[],
): IntegrationId | null {
  if (typeof entry.primary === 'string' && enabled.includes(entry.primary as IntegrationId)) {
    return entry.primary as IntegrationId;
  }
  return enabled[0] ?? null;
}

function parseClassEntry(entry: unknown): ClassSourcePrefs | null {
  if (!entry || typeof entry !== 'object') {
    return null;
  }
  const record = entry as Record<string, unknown>;
  const enabled = parseEnabledProviders(record);
  return ranked(parseClassPrimary(record, enabled), enabled);
}

export function parseSourcePrefs(raw: unknown): IntegrationSourcePrefs | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if (obj.version !== 1 || !obj.classes || typeof obj.classes !== 'object') {
    return null;
  }

  const classes = obj.classes as Record<string, unknown>;
  const result = emptySourcePrefs();

  for (const classDef of DATA_CLASSES) {
    const parsed = parseClassEntry(classes[classDef.id]);
    if (parsed) {
      result.classes[classDef.id] = parsed;
    }
  }
  return result;
}

/**
 * Resolve prefs for product reads. Null / invalid JSON → legacy defaults from
 * currently connected accounts (preserve pre-prefs behaviour).
 */
export function resolveSourcePrefs(
  raw: unknown,
  connected: readonly IntegrationId[],
): IntegrationSourcePrefs {
  const parsed = parseSourcePrefs(raw);
  if (!parsed) {
    return legacyDefaultsFromConnected(connected);
  }
  return sanitizePrefs(parsed, connected);
}

/** Drop disconnected providers; the others keep their rank. */
export function sanitizePrefs(
  prefs: IntegrationSourcePrefs,
  connected: readonly IntegrationId[],
): IntegrationSourcePrefs {
  const connectedSet = new Set(connected);
  const next = emptySourcePrefs();

  for (const classDef of DATA_CLASSES) {
    const current = prefs.classes[classDef.id] ?? emptyClassPrefs();
    const enabled = current.enabled.filter(
      (id) => connectedSet.has(id) && providerCoversClass(id, classDef.id),
    );
    next.classes[classDef.id] = ranked(current.primary, enabled);
  }
  return next;
}

export function isProviderEnabledForClass(
  prefs: IntegrationSourcePrefs,
  classId: DataClassId,
  provider: IntegrationId,
): boolean {
  return prefs.classes[classId]?.enabled.includes(provider) ?? false;
}

export function primaryForClass(
  prefs: IntegrationSourcePrefs,
  classId: DataClassId,
): IntegrationId | null {
  return prefs.classes[classId]?.primary ?? null;
}

/**
 * After connecting from a specific class: enable that class only (not other
 * classes the provider covers). Sets primary if this is the sole enabled source.
 */
export function enableProviderForClass(
  prefs: IntegrationSourcePrefs,
  classId: DataClassId,
  provider: IntegrationId,
): IntegrationSourcePrefs {
  if (!providerCoversClass(provider, classId)) {
    return prefs;
  }
  const next = clonePrefs(prefs);
  const slot = next.classes[classId];
  next.classes[classId] = ranked(slot.primary, [...slot.enabled, provider]);
  return next;
}

/**
 * After connecting from an account-level surface (settings modal) with no
 * data-class context: enable every class the provider can cover.
 */
export function enableProviderForAllCoveredClasses(
  prefs: IntegrationSourcePrefs,
  provider: IntegrationId,
): IntegrationSourcePrefs {
  let next = prefs;
  for (const classDef of DATA_CLASSES) {
    if (providerCoversClass(provider, classDef.id)) {
      next = enableProviderForClass(next, classDef.id, provider);
    }
  }
  return next;
}

export function disableProviderForClass(
  prefs: IntegrationSourcePrefs,
  classId: DataClassId,
  provider: IntegrationId,
): IntegrationSourcePrefs {
  const next = clonePrefs(prefs);
  const slot = next.classes[classId];
  slot.enabled = slot.enabled.filter((id) => id !== provider);
  if (slot.primary === provider) {
    slot.primary = slot.enabled[0] ?? null;
  }
  return next;
}

export function setPrimaryForClass(
  prefs: IntegrationSourcePrefs,
  classId: DataClassId,
  provider: IntegrationId,
): IntegrationSourcePrefs {
  if (!providerCoversClass(provider, classId)) {
    return prefs;
  }
  const next = clonePrefs(prefs);
  next.classes[classId] = ranked(provider, [...next.classes[classId].enabled, provider]);
  return next;
}

/** The athlete's whole order for a class. A source left out of it is not read for that class. */
export function setOrderForClass(
  prefs: IntegrationSourcePrefs,
  classId: DataClassId,
  order: readonly IntegrationId[],
): IntegrationSourcePrefs {
  const next = clonePrefs(prefs);
  const covering = order.filter((id) => providerCoversClass(id, classId));
  next.classes[classId] = ranked(covering[0], covering);
  return next;
}

/**
 * Whether `provider` comes before every one of `others` for a class. A source no longer read for the
 * class gives way to any that is; one not read itself never leads.
 */
export function outranks(
  prefs: IntegrationSourcePrefs,
  classId: DataClassId,
  provider: IntegrationId,
  others: readonly IntegrationId[],
): boolean {
  const slot = prefs.classes[classId];
  const order = ranked(slot?.primary, slot?.enabled ?? []).enabled;
  const rank = order.indexOf(provider);
  return (
    rank !== -1 && others.every((other) => !order.includes(other) || rank < order.indexOf(other))
  );
}

/** Remove a disconnected account from every class. */
export function removeProviderEverywhere(
  prefs: IntegrationSourcePrefs,
  provider: IntegrationId,
): IntegrationSourcePrefs {
  let next = prefs;
  for (const classDef of DATA_CLASSES) {
    next = disableProviderForClass(next, classDef.id, provider);
  }
  return next;
}

function clonePrefs(prefs: IntegrationSourcePrefs): IntegrationSourcePrefs {
  const classes = Object.fromEntries(
    DATA_CLASSES.map((classDef) => [
      classDef.id,
      { ...prefs.classes[classDef.id], enabled: [...prefs.classes[classDef.id].enabled] },
    ]),
  ) as Record<DataClassId, ClassSourcePrefs>;
  return { version: 1, classes };
}

export function catalogIntegrationIds(): IntegrationId[] {
  return PROVIDER_CATALOG.filter((p) => p.integrationId).map((p) => p.integrationId!);
}
