import type { AdminFunnel, Retention } from '@sharpit/app/lib/admin/product-funnel';
import { AdminPanel } from '@/components/admin/admin-panel';
import { percent } from '@/components/admin/admin-format';

const STEPS: { key: keyof AdminFunnel; label: string }[] = [
  { key: 'signedUp', label: 'Profils démarrés' },
  { key: 'onboarded', label: 'Onboarding fini' },
  { key: 'accountCreated', label: 'Compte créé' },
  { key: 'activitySynced', label: '1re activité' },
  { key: 'planAdded', label: 'Semaine de plan' },
  { key: 'paywallViewed', label: 'Paywall vu' },
  { key: 'subscribed', label: 'Abonnement' },
];

function ReturnFigure({ label, retention }: { label: string; retention: Retention }) {
  return (
    <div>
      <dt className="text-label">{label}</dt>
      <dd className="text-data mt-0.5 text-lg">
        {retention.eligible === 0 ? '—' : `${retention.returned}/${retention.eligible}`}
      </dd>
    </div>
  );
}

/**
 * Where new athletes stop (ADR-186): every step against the profiles started, so the steepest
 * drop is the widest gap between two bars. A guest writes its first week before its account
 * (ADR-190), which is why onboarding comes before the account.
 */
export function FunnelPanel({ funnel }: { funnel: AdminFunnel }) {
  const started = funnel.signedUp;
  const guests = started - funnel.accountCreated;
  return (
    <AdminPanel
      aside={`inscrits des ${funnel.cohortDays} derniers jours`}
      note={`${guests} invité${guests > 1 ? 's' : ''} sans compte : un invité qui ne s'inscrit pas est effacé après 48 h.`}
      title="Parcours des nouveaux"
    >
      <div className="grid gap-6 lg:grid-cols-[1fr_auto]">
        <ol className="space-y-2">
          {STEPS.map((step) => {
            const count = funnel[step.key] as number;
            const share = started === 0 ? 0 : count / started;
            return (
              <li
                key={step.key}
                className="grid grid-cols-[8.5rem_1fr_4.5rem] items-center gap-3 text-sm sm:grid-cols-[11rem_1fr_5.5rem]"
              >
                <span className="truncate">{step.label}</span>
                <span className="bg-muted h-2 overflow-hidden rounded-full">
                  <span
                    className="bg-foreground/75 block h-full rounded-full"
                    style={{ width: `${share * 100}%` }}
                  />
                </span>
                <span className="text-data text-right">
                  {count}
                  <span className="text-muted-foreground ml-1.5 text-xs">{percent(share)}</span>
                </span>
              </li>
            );
          })}
        </ol>
        <dl className="flex gap-6 lg:flex-col">
          <ReturnFigure label="Revenus à J7" retention={funnel.day7} />
          <ReturnFigure label="Revenus à J30" retention={funnel.day30} />
        </dl>
      </div>
    </AdminPanel>
  );
}
