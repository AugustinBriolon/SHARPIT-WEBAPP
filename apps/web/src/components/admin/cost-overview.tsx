import type { AdminCostOverview } from '@sharpit/app/lib/admin/business-costs';

const usd = (value: number) =>
  value.toLocaleString('fr-FR', { style: 'currency', currency: 'USD' });

const PLAN_LABELS: Record<string, string> = {
  'app.sharpit.pro.monthly': 'mensuel',
  'app.sharpit.pro.yearly': 'annuel',
};

const planLabel = (productId: string) => PLAN_LABELS[productId] ?? productId;

const FEATURE_LABELS: Record<string, string> = {
  coach: 'Coach (questions)',
  analysis: 'Analyses de séance',
  briefing: 'Briefing du matin',
  autoplan: 'Plans générés',
  meal: 'Repas décrits',
  nutrition: 'Lectures nutrition',
};

function Figure({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div>
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className="text-data text-xl font-semibold">{value}</p>
      {hint ? <p className="text-muted-foreground text-[11px]">{hint}</p> : null}
    </div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="analysis-panel rounded-analysis-lg px-5 py-4">
      <p className="text-label">{title}</p>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Rows({ rows }: { rows: { label: string; detail?: string; value: string }[] }) {
  return (
    <div className="divide-analysis-border divide-y text-sm">
      {rows.map((row) => (
        <div key={row.label} className="flex items-baseline justify-between gap-3 py-1.5">
          <p>
            {row.label}
            {row.detail ? (
              <span className="text-muted-foreground ml-2 text-xs">{row.detail}</span>
            ) : null}
          </p>
          <p className="text-data">{row.value}</p>
        </div>
      ))}
    </div>
  );
}

/** The AI bill per day, as bars scaled to the dearest day. */
function DailyBars({ days }: { days: AdminCostOverview['byDay'] }) {
  const peak = Math.max(...days.map(({ usd: value }) => value), 0);
  if (peak === 0) {
    return <p className="text-muted-foreground text-xs">Aucun appel IA sur la période.</p>;
  }
  return (
    <div aria-label="Coût IA par jour" className="flex h-20 items-end gap-0.5">
      {days.map((day) => (
        <div
          key={day.day}
          className="bg-foreground/70 min-h-px flex-1 rounded-t-sm"
          style={{ height: `${(day.usd / peak) * 100}%` }}
          title={`${day.day} · ${usd(day.usd)}`}
        />
      ))}
    </div>
  );
}

/** What SharpIt costs and earns over the month (ADR-197), from the recorded AI and the bills. */
export function CostOverview({ overview }: { overview: AdminCostOverview }) {
  const paidPro = overview.subscriptions.reduce((total, { count }) => total + count, 0);
  return (
    <div className="space-y-4">
      <Panel title={`Rentabilité · ${overview.windowDays} derniers jours`}>
        <div className="flex flex-wrap gap-6">
          <Figure
            hint="revenus − coûts fixes − IA"
            label="Résultat du mois"
            value={usd(overview.resultUsd)}
          />
          <Figure
            hint={`${paidPro} Pro payants`}
            label="Revenus nets"
            value={usd(overview.revenueUsd)}
          />
          <Figure label="Coûts fixes" value={usd(overview.fixedUsd)} />
          <Figure label="IA" value={usd(overview.aiTotalUsd)} />
          <Figure
            hint="au prix mensuel"
            label="Pro pour l'équilibre"
            value={overview.proToBreakEven === null ? 'jamais' : String(overview.proToBreakEven)}
          />
        </div>
        <p className="text-muted-foreground mt-2 text-xs">
          Revenus : prix App Store hors TVA, moins la commission d&apos;Apple, en dollars. Un Pro
          offert depuis cette page ne rapporte rien
          {overview.manualPro > 0 ? ` (${overview.manualPro} aujourd'hui)` : ''}.
        </p>
      </Panel>

      <Panel title="IA par palier">
        <Rows
          rows={overview.byTier.map((tier) => ({
            label: tier.tier === 'PRO' ? 'Pro' : 'Free',
            detail: `${tier.withAi} sur ${tier.athletes} avec un appel`,
            value: usd(tier.usd),
          }))}
        />
        <div className="mt-3 flex flex-wrap gap-6">
          <Figure
            label="Moyenne par Pro actif"
            value={overview.aiPerProUsd === null ? '—' : usd(overview.aiPerProUsd)}
          />
          <Figure
            label="Pro le plus coûteux"
            value={overview.heaviestProUsd === null ? '—' : usd(overview.heaviestProUsd)}
          />
        </div>
      </Panel>

      <Panel title="Marge par Pro · par mois">
        {overview.proMargins.length === 0 ? (
          <p className="text-muted-foreground text-xs">Aucun athlète Pro.</p>
        ) : (
          <Rows
            rows={overview.proMargins.map((pro) => ({
              label: pro.athleteId,
              detail: `${pro.productId === null ? 'offert' : planLabel(pro.productId)} · IA ${usd(pro.aiUsd)}`,
              value: usd(pro.marginUsd),
            }))}
          />
        )}
        <p className="text-muted-foreground mt-2 text-xs">
          Ce que rapporte son abonnement, hors TVA et Apple, moins son IA du mois. En tête, les
          moins rentables.
        </p>
      </Panel>

      <Panel title="Plafond du coach · rejoué sur le mois">
        <Rows
          rows={overview.budgetReplay.map((replay) => ({
            label: replay.label,
            detail:
              replay.athletesBlocked === 0
                ? 'personne bloqué'
                : `${replay.athletesBlocked} athlète${replay.athletesBlocked > 1 ? 's' : ''} bloqué${replay.athletesBlocked > 1 ? 's' : ''}`,
            value: `${replay.blockedCalls} refus`,
          }))}
        />
        <p className="text-muted-foreground mt-2 text-xs">
          Les {overview.coachCalls} questions des Pro de ces {overview.windowDays} jours, rejouées
          contre chaque plafond : un plafond ne change que s&apos;il ne refuse rien à l&apos;usage
          réel.
        </p>
      </Panel>

      <Panel title="IA par usage">
        <Rows
          rows={overview.byFeature.map((feature) => ({
            label: FEATURE_LABELS[feature.feature] ?? feature.feature,
            detail: `${feature.calls} appel${feature.calls > 1 ? 's' : ''}`,
            value: usd(feature.usd),
          }))}
        />
        <div className="mt-4">
          <DailyBars days={overview.byDay} />
        </div>
      </Panel>

      <Panel title="Coûts fixes · par mois">
        <Rows rows={overview.fixed.map((cost) => ({ label: cost.label, value: usd(cost.usd) }))} />
        <p className="text-muted-foreground mt-2 text-xs">
          Montants saisis à la main dans business-costs.ts. Clerk, Sentry, Langfuse et Upstash sont
          gratuits à ce volume.
        </p>
      </Panel>
    </div>
  );
}
