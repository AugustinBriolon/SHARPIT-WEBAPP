/**
 * The numbers a zone's follow-up is judged by, set per zone and per athlete (ADR-180) instead
 * of one value for everyone. Two sources:
 *
 * - **The tissue** the zone names (muscle, tendon, ligament, bone, or a joint / non-specific
 *   pain), read from its words. Healing and re-injury timing differ by tissue: a hamstring strain
 *   recurs mostly in the first month back (van der Horst 2016), an ankle sprain stays fragile
 *   about a year (Hubbard & Hicks-Little 2008), a bone stress injury takes 12–14 weeks back to
 *   running and is rehabilitated pain-free (Warden 2014; Hoenig 2023).
 * - **The athlete's own readings**: how much they move from one to the next (the noise), and how
 *   much is a real change for them — 2 points or 30 % of where they started (Farrar 2001;
 *   Salaffi 2004), never less than the noise (Childs 2005: ~2 points for one NRS reading).
 *
 * Every value here is anchored on those sources but not validated for this use; a
 * physiotherapist's review is owed before they are treated as settled.
 *
 * Pure: no I/O, no React.
 */

export type ZoneTissue = 'muscle' | 'tendon' | 'ligament' | 'bone' | 'joint';

/** What a zone says about itself: its kind and its words. */
export type DescribedZone = {
  category: string;
  bodyPart?: string | null;
  title?: string | null;
  description?: string | null;
};

/** Lower case without accents, as `normalizeRegion` reads a region (not imported: a cycle). */
function plain(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/** Checked in this order: a word naming the injury beats one naming the place. */
const TISSUE_WORDS: ReadonlyArray<{ tissue: ZoneTissue; words: readonly string[] }> = [
  {
    tissue: 'bone',
    words: ['fracture', 'osseu', 'periost', 'metatars'],
  },
  { tissue: 'ligament', words: ['entorse', 'ligament', 'lca', 'lcp', 'menisque'] },
  { tissue: 'tendon', words: ['tendin', 'tendon', 'achille', 'aponevros', 'fascia'] },
  {
    tissue: 'muscle',
    words: [
      'dechirure',
      'elongation',
      'claquage',
      'contracture',
      'courbature',
      'ischio',
      'mollet',
      'quadriceps',
      'adducteur',
      'psoas',
      'cuisse',
    ],
  },
];

/**
 * The tissue a pain or an injury is in, read from its words. A joint or a pain the words do not
 * place (back, knee, « douleur ») is `joint`, whose windows are the most neutral. Posture and
 * mobility are never a tissue injury.
 */
export function zoneTissue(zone: DescribedZone): ZoneTissue {
  const category = zone.category.toUpperCase();
  if (category !== 'PAIN' && category !== 'INJURY') {
    return 'joint';
  }
  const text = plain([zone.title, zone.bodyPart, zone.description].join(' '));
  const found = TISSUE_WORDS.find(({ words }) => words.some((word) => text.includes(word)));
  if (found) {
    return found.tissue;
  }
  // An injury at the ankle with no other word is almost always a sprain.
  return category === 'INJURY' && text.includes('cheville') ? 'ligament' : 'joint';
}

type TissueWindows = {
  /** The quiet run that must stand before closing the zone is offered. */
  closeQuietDays: number;
  /** After closing, how long training still guards it. */
  relapseWatchDays: number;
  /** The highest reading that still counts as quiet: bone is rehabilitated pain-free. */
  quietCeiling: number;
};

export const TISSUE_WINDOWS: Record<ZoneTissue, TissueWindows> = {
  muscle: { closeQuietDays: 21, relapseWatchDays: 60, quietCeiling: 2 },
  tendon: { closeQuietDays: 42, relapseWatchDays: 180, quietCeiling: 2 },
  ligament: { closeQuietDays: 42, relapseWatchDays: 365, quietCeiling: 2 },
  bone: { closeQuietDays: 28, relapseWatchDays: 180, quietCeiling: 0 },
  // No source for a back or a knee pain: the values the app used before ADR-180.
  joint: { closeQuietDays: 21, relapseWatchDays: 42, quietCeiling: 2 },
};

/** The longest relapse watch: how far back a resolved zone may still matter. */
export const MAX_RELAPSE_WATCH_DAYS = Math.max(
  ...Object.values(TISSUE_WINDOWS).map((windows) => windows.relapseWatchDays),
);

const SEVERE_READING = 6;
const SEVERE_IMPACTS = new Set(['LIMITING', 'STOPPED']);

/** The episode at its worst: its highest reading and whether it ever stopped or limited training. */
export type EpisodePeak = { peakSeverity: number | null; peakImpact: string | null };

/**
 * The quiet run a zone needs before closing is offered: its tissue's, half as long again for a
 * severe episode (a reading at 6 or more) and again for one that limited training — a product
 * heuristic on top of the tissue windows, for muscle and tendon only.
 */
export function closingWindowDays(zone: DescribedZone, peak: EpisodePeak): number {
  const tissue = zoneTissue(zone);
  const base = TISSUE_WINDOWS[tissue].closeQuietDays;
  if (tissue !== 'muscle' && tissue !== 'tendon') {
    return base;
  }
  const severe = (peak.peakSeverity ?? 0) >= SEVERE_READING ? 1.5 : 1;
  const limiting = peak.peakImpact && SEVERE_IMPACTS.has(peak.peakImpact) ? 1.5 : 1;
  return Math.round(base * severe * limiting);
}

/** How long a resolved zone stays watched; a muscle that stopped training is watched longer. */
export function relapseWatchDays(zone: DescribedZone, peak: EpisodePeak): number {
  const tissue = zoneTissue(zone);
  if (tissue === 'muscle' && peak.peakImpact === 'STOPPED') {
    return 90;
  }
  return TISSUE_WINDOWS[tissue].relapseWatchDays;
}

/** The detectable change of one NRS reading when the athlete's own noise is not known yet. */
export const DEFAULT_DETECTABLE_CHANGE = 2;
/** Fewer readings than this say nothing about the athlete's noise. */
const NOISE_MIN_READINGS = 4;
/** shortcut: a zone that moved a lot reads as noisy; capped so a real improvement still shows. */
const MAX_DETECTABLE_CHANGE = 4;

/**
 * The athlete's reading-to-reading noise, from successive readings (oldest first):
 * σ = √(Σ(xₖ − xₖ₋₁)² / 2(n−1)). Null below four readings.
 */
export function readingNoise(readings: readonly number[]): number | null {
  if (readings.length < NOISE_MIN_READINGS) {
    return null;
  }
  let sum = 0;
  for (let k = 1; k < readings.length; k += 1) {
    sum += (readings[k] - readings[k - 1]) ** 2;
  }
  return Math.sqrt(sum / (2 * (readings.length - 1)));
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}

/** How far a trend must move to mean something for this athlete, in NRS points. */
export type TrendThresholds = { worsen: number; improve: number };

/**
 * From the athlete's readings, oldest first. A real change is 2 points or 30 % of the starting
 * pain (the median of the first three), and never smaller than the noise (2.77 σ, 95 % of two
 * readings). Worsening is said a little sooner (≥ 1.5 points): a false alarm only costs a
 * question; an improvement needs the full change.
 */
export function trendThresholds(readings: readonly number[]): TrendThresholds {
  const noise = readingNoise(readings);
  const detectable =
    noise === null ? DEFAULT_DETECTABLE_CHANGE : Math.min(2.77 * noise, MAX_DETECTABLE_CHANGE);
  const baseline = readings.length > 0 ? median(readings.slice(0, 3)) : 0;
  const meaningful = Math.max(2, 0.3 * baseline);
  return {
    worsen: Math.max(1.5, Math.min(meaningful, detectable)),
    improve: Math.max(meaningful, detectable),
  };
}
