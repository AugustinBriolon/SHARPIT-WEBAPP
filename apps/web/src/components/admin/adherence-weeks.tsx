import {
  ADHERENCE_TARGET,
  type AdherenceWeek,
  type PlanAdherence,
} from '@sharpit/app/lib/admin/plan-adherence';

export const formatAdherence = (rate: number) => `${Math.round(rate * 100)} %`;

function WeekCell({ week }: { week: AdherenceWeek }) {
  const { all, key, status } = week;
  const onTarget = status === 'closed' && all.rate !== null && all.rate >= ADHERENCE_TARGET;
  const title =
    all.rate === null
      ? `S${week.week} · rien de prévu sur les jours passés`
      : `S${week.week}${status === 'running' ? ' (en cours)' : ''} · ${all.done}/${all.planned} séances · clés ${key.done}/${key.planned}`;
  return (
    <span
      title={title}
      className={`text-data rounded-analysis-sm inline-flex h-7 w-12 items-center justify-center text-xs ${
        onTarget ? 'bg-highlight text-highlight-foreground' : 'bg-muted'
      } ${status === 'running' ? 'text-muted-foreground' : ''}`}
    >
      {status === 'upcoming' || all.rate === null ? '—' : formatAdherence(all.rate)}
    </span>
  );
}

/** Week 1–4 adherence of one athlete (ADR-102): lime once a closed week reaches the target. */
export function AdherenceWeeks({ adherence }: { adherence: PlanAdherence | null }) {
  if (!adherence) {
    return <span className="text-label">Aucune séance prévue</span>;
  }
  return (
    <span aria-label={`Adhérence au plan depuis le ${adherence.startsOn}`} className="flex gap-1">
      {adherence.weeks.map((week) => (
        <WeekCell key={week.week} week={week} />
      ))}
    </span>
  );
}
