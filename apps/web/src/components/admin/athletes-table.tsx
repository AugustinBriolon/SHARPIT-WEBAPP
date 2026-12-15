import type { AdminAthleteView } from '@sharpit/app/lib/web/payloads';
import { AdherenceWeeks } from '@/components/admin/adherence-weeks';
import { AthleteTierToggle } from '@/components/admin/athlete-tier-toggle';
import { plural, shortDay, usd } from '@/components/admin/admin-format';

/** Nothing happened on the account this month: no AI call, nothing planned, not Pro. */
const isIdle = (athlete: AdminAthleteView) =>
  athlete.aiCost === null && athlete.adherence === null && athlete.tier !== 'PRO';

function AthleteRows({ athletes }: { athletes: AdminAthleteView[] }) {
  return (
    <tbody className="divide-analysis-border divide-y">
      {athletes.map((athlete) => (
        <tr key={athlete.id} className="align-middle">
          <td className="max-w-0 py-3 pr-4">
            <p className="truncate text-sm">{athlete.email ?? athlete.clerkUserId}</p>
            <p className="text-muted-foreground text-data truncate text-xs">{athlete.id}</p>
          </td>
          <td className="text-muted-foreground py-3 pr-4 text-sm whitespace-nowrap">
            {shortDay(athlete.createdAt)}
          </td>
          <td className="py-3 pr-4">
            <AdherenceWeeks adherence={athlete.adherence} />
          </td>
          <td
            className="text-data py-3 pr-4 text-right text-sm whitespace-nowrap"
            title={athlete.aiCost ? `dont coach ${usd(athlete.aiCost.coachUsd)}` : undefined}
          >
            {athlete.aiCost ? usd(athlete.aiCost.totalUsd) : '—'}
          </td>
          <td className="py-3 pl-4">
            <AthleteTierToggle athleteId={athlete.id} tier={athlete.tier} />
          </td>
        </tr>
      ))}
    </tbody>
  );
}

/** Both tables share their columns, so the folded accounts line up under the active ones. */
function Columns() {
  return (
    <colgroup>
      <col className="w-[32%]" />
      <col className="w-[9%]" />
      <col className="w-[24%]" />
      <col className="w-[11%]" />
      <col className="w-[24%]" />
    </colgroup>
  );
}

function Head() {
  return (
    <thead className="text-label text-left">
      <tr>
        <th className="pb-2 font-normal">Compte</th>
        <th className="pb-2 font-normal">Inscrit</th>
        <th className="pb-2 font-normal">Adhérence S1–S4</th>
        <th className="pb-2 text-right font-normal">IA · 30 j</th>
        <th className="pb-2 pl-4 font-normal">Palier</th>
      </tr>
    </thead>
  );
}

/**
 * Every account, the active ones first; those with nothing this month fold away, since a page of
 * unused guest accounts hid the few that matter.
 */
export function AthletesTable({ athletes }: { athletes: AdminAthleteView[] }) {
  const active = athletes.filter((athlete) => !isIdle(athlete));
  const idle = athletes.filter(isIdle);
  return (
    <section className="analysis-panel px-5 py-4">
      <header className="flex items-baseline justify-between gap-3">
        <h2 className="text-card-title">Comptes</h2>
        <p className="text-label">
          {plural(active.length, 'actif')} sur {athletes.length}
        </p>
      </header>
      <div className="mt-3 overflow-x-auto overscroll-x-contain">
        <table className="w-full min-w-[52rem] table-fixed">
          <Columns />
          <Head />
          <AthleteRows athletes={active} />
        </table>
      </div>
      {idle.length > 0 ? (
        <details className="group border-analysis-border mt-2 border-t pt-3">
          <summary className="text-label hover:text-foreground cursor-pointer list-none transition-[color] duration-150">
            {plural(idle.length, 'compte')} sans activité ce mois-ci
            <span className="ml-1 inline-block transition-transform duration-150 group-open:rotate-90">
              ›
            </span>
          </summary>
          <div className="mt-2 overflow-x-auto overscroll-x-contain">
            <table className="w-full min-w-[52rem] table-fixed">
              <Columns />
              <AthleteRows athletes={idle} />
            </table>
          </div>
        </details>
      ) : null}
    </section>
  );
}
