import type { AdminAiReferrals } from '@sharpit/app/lib/admin/ai-referrals';
import type { AiReferralSource } from '@sharpit/app/lib/seo/ai-referrals';
import { AdminPanel, AdminRow } from '@/components/admin/admin-panel';
import { percent, plural } from '@/components/admin/admin-format';

const ASSISTANT_LABELS: Record<AiReferralSource, string> = {
  chatgpt: 'ChatGPT',
  perplexity: 'Perplexity',
  gemini: 'Gemini',
  claude: 'Claude',
  copilot: 'Copilot',
  mistral: 'Le Chat',
};

/**
 * The visits AI assistants sent to sharpit.app (ADR-195): which assistant, and the page each visit
 * landed on, so the guides an assistant quotes show up first.
 */
export function AiReferralsPanel({ referrals }: { referrals: AdminAiReferrals }) {
  return (
    <AdminPanel
      aside={`${plural(referrals.total, 'visite')} · ${referrals.windowDays} j`}
      note="Compté sur sharpit.app quand le visiteur arrive d'un assistant (page d'origine ou utm_source), sans cookie ni identifiant."
      title="Visites venues des IA"
    >
      {referrals.total === 0 ? (
        <p className="text-label py-2">Aucune visite venue d&apos;une IA sur la période.</p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <ol className="space-y-2">
            {referrals.bySource.map(({ source, visits }) => {
              const share = visits / referrals.total;
              return (
                <li
                  key={source}
                  className="grid grid-cols-[6.5rem_1fr_4.5rem] items-center gap-3 text-sm"
                >
                  <span className="truncate">{ASSISTANT_LABELS[source]}</span>
                  <span className="bg-muted h-2 overflow-hidden rounded-full">
                    <span
                      className="bg-foreground/75 block h-full rounded-full"
                      style={{ width: `${share * 100}%` }}
                    />
                  </span>
                  <span className="text-data text-right">
                    {visits}
                    <span className="text-muted-foreground ml-1.5 text-xs">{percent(share)}</span>
                  </span>
                </li>
              );
            })}
          </ol>
          <div className="divide-analysis-border min-w-0 divide-y">
            {referrals.topPages.map(({ path, visits }) => (
              <AdminRow key={path} label={path} value={visits} />
            ))}
          </div>
        </div>
      )}
    </AdminPanel>
  );
}
