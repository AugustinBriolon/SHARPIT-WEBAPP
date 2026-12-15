/** The week's load against the week before, as a signed share; null without a week before. */
export function loadChange(stats: { totalLoad: number; prevTotalLoad: number }): string | null {
  if (stats.prevTotalLoad <= 0) {
    return null;
  }
  const change = Math.round(((stats.totalLoad - stats.prevTotalLoad) / stats.prevTotalLoad) * 100);
  return `${change > 0 ? '+' : ''}${change} % sur la semaine d’avant`;
}

/** Why a week came as figures without the coach's text (ADR-196). */
export type ComputedReviewReason = 'pro' | 'consent';

/** What stands where the coach's text would be; null when the coach wrote it. */
export function missingTextLine(reason: ComputedReviewReason | null | undefined): string | null {
  if (reason === 'pro') {
    return 'Le bilan écrit du coach fait partie de SharpIt Pro : ici, tes chiffres seuls.';
  }
  if (reason === 'consent') {
    return 'Sans ton accord pour le traitement par l’IA, le coach n’écrit pas de bilan : ici, tes chiffres seuls.';
  }
  return null;
}

/** A computed week is worth listing only when something was planned or done in it. */
export function hasWeekToShow(
  stats: { sessionsDone: number; sessionsPlanned: number } | null,
): boolean {
  return stats !== null && (stats.sessionsDone > 0 || stats.sessionsPlanned > 0);
}
