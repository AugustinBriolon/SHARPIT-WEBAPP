import { AiReferralsPanel } from '@/components/admin/ai-referrals-panel';
import { AthletesTable } from '@/components/admin/athletes-table';
import {
  AiCostPanel,
  CeilingReplayPanel,
  MonthSummary,
  ProMarginsPanel,
  SpendPanel,
} from '@/components/admin/cost-overview';
import { shortDay } from '@/components/admin/admin-format';
import { FunnelPanel } from '@/components/admin/funnel-panel';
import type { AdminAiReferrals } from '@sharpit/app/lib/admin/ai-referrals';
import type { AdminFunnel } from '@sharpit/app/lib/admin/product-funnel';
import type { AdminCostOverview } from '@sharpit/app/lib/admin/business-costs';
import { summarizeCohort } from '@sharpit/app/lib/admin/plan-adherence';
import type { AdminAthleteView } from '@sharpit/app/lib/web/payloads';
import { cachedServerApiJson } from '@sharpit/ui/server/api-client';

export default async function AdminPage() {
  const [athleteList, costs, funnel, referrals] = await Promise.all([
    cachedServerApiJson<AdminAthleteView[]>('/api/web/admin-athletes', true),
    cachedServerApiJson<AdminCostOverview>('/api/web/admin-costs', true),
    cachedServerApiJson<AdminFunnel>('/api/web/admin-funnel', true),
    cachedServerApiJson<AdminAiReferrals>('/api/web/admin-ai-referrals', true),
  ]);
  const athletes = athleteList ?? [];
  const cohort = summarizeCohort(
    athletes.flatMap(({ adherence }) => (adherence ? [adherence] : [])),
  );

  return (
    <div className="space-y-4">
      <header className="mb-6">
        <h1 className="text-page-title">Pilotage</h1>
        <p className="text-label mt-1">
          {costs
            ? `${costs.windowDays} derniers jours, jusqu'au ${shortDay(costs.byDay.at(-1)?.day ?? new Date())}`
            : 'Chiffres du mois indisponibles'}
        </p>
      </header>

      {costs ? (
        <>
          <MonthSummary cohort={cohort} overview={costs} />
          <div className="grid gap-4 lg:grid-cols-3">
            <AiCostPanel overview={costs} />
            <SpendPanel overview={costs} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <ProMarginsPanel overview={costs} />
            <CeilingReplayPanel overview={costs} />
          </div>
        </>
      ) : null}

      {referrals ? <AiReferralsPanel referrals={referrals} /> : null}
      {funnel ? <FunnelPanel funnel={funnel} /> : null}

      <AthletesTable athletes={athletes} />
    </div>
  );
}
