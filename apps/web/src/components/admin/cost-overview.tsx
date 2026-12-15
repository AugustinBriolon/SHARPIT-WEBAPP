import type { AdminCostOverview } from '@sharpit/app/lib/admin/business-costs';
import type { CohortAdherence } from '@sharpit/app/lib/admin/plan-adherence';
import { Fragment } from 'react';
import { AdminPanel, AdminRow } from '@/components/admin/admin-panel';
import { percent, plural, shortDay, usd } from '@/components/admin/admin-format';

const FEATURE_LABELS: Record<string, string> = {
  coach: 'Questions au coach',
  analysis: 'Analyses et récits',
  briefing: 'Briefing du matin',
  autoplan: 'Plans générés',
  meal: 'Repas décrits',
  nutrition: 'Lectures nutrition',
};

const PLAN_LABELS: Record<string, string> = {
  'app.sharpit.pro.monthly': 'mensuel',
  'app.sharpit.pro.yearly': 'annuel',
};

const planLabel = (productId: string | null) =>
  productId === null ? 'offert' : (PLAN_LABELS[productId] ?? productId);

function Kpi({
  label,
  value,
  foot,
  title,
  className = '',
}: {
  label: string;
  value: string;
  foot: string;
  title?: string;
  className?: string;
}) {
  return (
    <div className={`min-w-0 px-5 py-4 ${className}`} title={title}>
      <p className="text-label">{label}</p>
      <p className="text-data mt-1 text-2xl">{value}</p>
      <p className="text-muted-foreground mt-0.5 truncate text-xs">{foot}</p>
    </div>
  );
}

/** The month in five figures: what it made, what came in, what it cost, the target, the outcome. */
export function MonthSummary({
  overview,
  cohort,
}: {
  overview: AdminCostOverview;
  cohort: CohortAdherence;
}) {
  const paidPro = overview.subscriptions.reduce((total, { count }) => total + count, 0);
  const lastClosed = [...cohort.meanByWeek].reverse().find((mean) => mean !== null);
  return (
    <section
      aria-label="Le mois en chiffres"
      className="analysis-panel divide-analysis-border grid grid-cols-2 divide-y sm:divide-y-0 lg:grid-cols-5 lg:divide-x"
    >
      <Kpi
        foot="après coûts fixes et IA"
        label="Résultat du mois"
        value={usd(overview.resultUsd)}
      />
      <Kpi
        foot={plural(paidPro, 'Pro payant')}
        label="Revenus nets"
        value={usd(overview.revenueUsd)}
      />
      <Kpi
        foot={`dont IA ${usd(overview.aiTotalUsd)}`}
        label="Coûts"
        value={usd(overview.fixedUsd + overview.aiTotalUsd)}
      />
      <Kpi
        foot="au prix mensuel"
        label="Pro pour l'équilibre"
        value={overview.proToBreakEven === null ? 'jamais' : String(overview.proToBreakEven)}
      />
      <Kpi
        className="col-span-2 lg:col-span-1"
        label="Adhérence au plan"
        title={`Semaine 4 à 70 % ou plus : ${cohort.weekFourOnTarget} sur ${cohort.weekFourClosed}`}
        value={lastClosed === undefined || lastClosed === null ? '—' : percent(lastClosed)}
        foot={cohort.meanByWeek
          .map((mean, index) => `S${index + 1} ${mean === null ? '—' : Math.round(mean * 100)}`)
          .join(' · ')}
      />
    </section>
  );
}

/** The AI bill per day, scaled to the dearest day, with its scale and its two ends written. */
function DailyBars({ days }: { days: AdminCostOverview['byDay'] }) {
  const peak = Math.max(...days.map(({ usd: value }) => value), 0);
  if (peak === 0) {
    return <p className="text-label py-8 text-center">Aucun appel IA sur la période.</p>;
  }
  return (
    <figure>
      <div className="relative">
        <p className="text-muted-foreground text-data absolute top-0 left-0 text-[11px]">
          {usd(peak)}
        </p>
        <div
          aria-label="Coût IA par jour"
          className="flex h-32 items-end gap-[3px] pt-5"
          role="img"
        >
          {days.map((day) => (
            <div
              key={day.day}
              className="bg-foreground/75 hover:bg-foreground min-h-px flex-1 rounded-t-[2px] transition-[background-color] duration-150"
              style={{ height: `${(day.usd / peak) * 100}%` }}
              title={`${shortDay(day.day)} · ${usd(day.usd)}`}
            />
          ))}
        </div>
      </div>
      <figcaption className="text-muted-foreground mt-1.5 flex justify-between text-[11px]">
        <span>{shortDay(days[0]!.day)}</span>
        <span>{shortDay(days.at(-1)!.day)}</span>
      </figcaption>
    </figure>
  );
}

/** Where the AI money goes: the month day by day, then each feature's calls, cost and share. */
export function AiCostPanel({ overview }: { overview: AdminCostOverview }) {
  return (
    <AdminPanel
      aside={usd(overview.aiTotalUsd)}
      className="lg:col-span-2"
      note="Prix catalogue de l'AI Gateway, cache compris (ADR-104)."
      title="Coût IA"
    >
      <DailyBars days={overview.byDay} />
      <table className="mt-5 w-full text-sm">
        <thead className="text-label text-left">
          <tr>
            <th className="pb-1 font-normal">Usage</th>
            <th className="pb-1 text-right font-normal">Appels</th>
            <th className="pb-1 text-right font-normal">Coût</th>
            <th className="hidden pb-1 pl-4 font-normal sm:table-cell">Part</th>
          </tr>
        </thead>
        <tbody className="divide-analysis-border divide-y">
          {overview.byFeature.map((feature) => {
            const share = overview.aiTotalUsd === 0 ? 0 : feature.usd / overview.aiTotalUsd;
            return (
              <tr key={feature.feature}>
                <td className="py-2">{FEATURE_LABELS[feature.feature] ?? feature.feature}</td>
                <td className="text-data text-muted-foreground py-2 text-right">{feature.calls}</td>
                <td className="text-data py-2 text-right">{usd(feature.usd)}</td>
                <td className="hidden w-1/3 py-2 pl-4 sm:table-cell">
                  <div className="flex items-center gap-2">
                    <div className="bg-muted h-1.5 flex-1 overflow-hidden rounded-full">
                      <div
                        className="bg-foreground/70 h-full rounded-full"
                        style={{ width: `${share * 100}%` }}
                      />
                    </div>
                    <span className="text-data text-muted-foreground w-10 text-right text-xs">
                      {percent(share)}
                    </span>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </AdminPanel>
  );
}

/** Every bill of the month and who the AI was spent on, Free against Pro. */
export function SpendPanel({ overview }: { overview: AdminCostOverview }) {
  return (
    <AdminPanel
      aside={usd(overview.fixedUsd + overview.aiTotalUsd)}
      note="Neon est lu sur son API une fois par jour ; seule la projection compte dans le total. Clerk, Sentry, Langfuse et Upstash sont gratuits à ce volume ; Vercel et le compte Apple, partagés avec d'autres projets, sont exclus."
      title="Dépenses du mois"
    >
      <div className="divide-analysis-border divide-y">
        {overview.fixed.map((cost) => (
          <Fragment key={cost.label}>
            {cost.soFarUsd === undefined ? null : (
              <AdminRow detail="consommé à ce jour" label={cost.label} value={usd(cost.soFarUsd)} />
            )}
            <AdminRow
              detail={cost.soFarUsd === undefined ? undefined : 'projeté sur le mois'}
              label={cost.label}
              value={usd(cost.usd)}
            />
          </Fragment>
        ))}
        {overview.byTier.map((tier) => (
          <AdminRow
            key={tier.tier}
            detail={`${tier.withAi} sur ${tier.athletes}`}
            label={tier.tier === 'PRO' ? 'IA · Pro' : 'IA · Free'}
            value={usd(tier.usd)}
          />
        ))}
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3">
        <div>
          <dt className="text-label">Moyenne par Pro actif</dt>
          <dd className="text-data mt-0.5 text-lg">
            {overview.aiPerProUsd === null ? '—' : usd(overview.aiPerProUsd)}
          </dd>
        </div>
        <div>
          <dt className="text-label">Pro le plus coûteux</dt>
          <dd className="text-data mt-0.5 text-lg">
            {overview.heaviestProUsd === null ? '—' : usd(overview.heaviestProUsd)}
          </dd>
        </div>
      </dl>
    </AdminPanel>
  );
}

/** Each Pro athlete's plan against their own AI, the least profitable first. */
export function ProMarginsPanel({ overview }: { overview: AdminCostOverview }) {
  return (
    <AdminPanel
      note="Abonnement hors TVA et commission d'Apple, moins l'IA de l'athlète sur le mois."
      title="Marge par Pro"
    >
      {overview.proMargins.length === 0 ? (
        <p className="text-label py-4">Aucun athlète Pro.</p>
      ) : (
        <div className="divide-analysis-border divide-y">
          {overview.proMargins.map((pro) => (
            <AdminRow
              key={pro.athleteId}
              detail={`${planLabel(pro.productId)} · IA ${usd(pro.aiUsd)}`}
              label={<span className="text-data">{pro.athleteId}</span>}
              value={usd(pro.marginUsd)}
            />
          ))}
        </div>
      )}
    </AdminPanel>
  );
}

/** What each candidate coach ceiling would have refused this month, replayed on real calls. */
export function CeilingReplayPanel({ overview }: { overview: AdminCostOverview }) {
  return (
    <AdminPanel
      aside={plural(overview.coachCalls, 'question')}
      note="Les questions des Pro du mois, rejouées contre chaque plafond : on n'en change que s'il ne refuse rien à l'usage réel."
      title="Plafond du coach, rejoué"
    >
      <div className="divide-analysis-border divide-y">
        {overview.budgetReplay.map((replay) => (
          <AdminRow
            key={replay.label}
            label={replay.label}
            value={`${replay.blockedCalls} refus`}
            detail={
              replay.athletesBlocked === 0
                ? 'personne bloqué'
                : `${plural(replay.athletesBlocked, 'athlète')} bloqué${replay.athletesBlocked > 1 ? 's' : ''}`
            }
          />
        ))}
      </div>
    </AdminPanel>
  );
}
