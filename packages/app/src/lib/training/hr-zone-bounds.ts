/**
 * Heart-rate zone bounds, as percentages, for the three methods of ADR-165. The app's activity
 * analysis and the public zone calculator both read them, so a zone on sharpit.app is the zone
 * the app shows.
 */

/** Zone names, Z1 to Z5, as the app labels them. */
export const HR_ZONE_NAMES = ['Récupération', 'Endurance', 'Tempo', 'Seuil', 'VO2max+'] as const;

/** Lower bound of Z1 to Z5 and the upper bound of Z5, in % of lactate-threshold HR. */
export const LTHR_ZONE_BOUNDS = [0, 81, 89, 93, 100, null] as const;

/**
 * The common five-zone model, used both for % of max HR and for % of the heart-rate reserve
 * (Karvonen: rest + pct × (max − rest)).
 */
export const HR_PERCENT_ZONE_BOUNDS = [0, 60, 70, 80, 90, null] as const;
