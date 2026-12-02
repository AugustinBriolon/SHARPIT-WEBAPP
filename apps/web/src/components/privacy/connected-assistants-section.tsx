'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@sharpit/ui/components/ui/button';
import { useConfirmDialog } from '@/components/ui/confirm-dialog';
import { toast } from '@/components/ui/toast';
import { revokeConnectedAssistant } from '@/client/query/fetchers/privacy';

/** One row of `GET /api/v1/connected-assistants` (ADR-167). */
export type ConnectedAssistant = {
  id: string;
  name: string;
  clientHost: string | null;
  firstUsedAt: string;
  lastUsedAt: string;
};

const lastUsedFormat = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

function AssistantRow({
  assistant,
  busy,
  onRevoke,
}: {
  assistant: ConnectedAssistant;
  busy: boolean;
  onRevoke: () => void;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{assistant.name}</p>
        <p className="text-muted-foreground text-xs">
          Utilisé pour la dernière fois le {lastUsedFormat.format(new Date(assistant.lastUsedAt))}
        </p>
      </div>
      <Button disabled={busy} type="button" variant="outline" onClick={onRevoke}>
        Retirer l&apos;accès
      </Button>
    </li>
  );
}

/** The AI assistants reading the athlete's data through the MCP connector, each revocable. */
export function ConnectedAssistantsSection({ initial }: { initial: ConnectedAssistant[] }) {
  const router = useRouter();
  const { confirm, dialog } = useConfirmDialog();
  const [assistants, setAssistants] = useState(initial);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function revoke(assistant: ConnectedAssistant) {
    const ok = await confirm({
      title: `Retirer l’accès à ${assistant.name} ?`,
      description:
        'L’assistant ne pourra plus lire tes données SharpIt. Pour le reconnecter, il faudra l’autoriser à nouveau.',
      confirmLabel: 'Retirer l’accès',
      cancelLabel: 'Annuler',
      variant: 'destructive',
    });
    if (!ok) {
      return;
    }
    setBusyId(assistant.id);
    try {
      if ((await revokeConnectedAssistant(assistant.id)) === 'revoke_failed') {
        toast.error(
          'SharpIt n’a pas pu couper l’accès. Retire aussi le connecteur dans ton assistant.',
        );
        return;
      }
      setAssistants((current) => current.filter((item) => item.id !== assistant.id));
      toast.success('Accès retiré');
      router.refresh();
    } catch {
      toast.error('Retrait impossible');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="analysis-panel rounded-analysis-lg space-y-3 px-4 py-4">
      {dialog}
      <p className="text-label">Assistants connectés</p>
      {assistants.length === 0 ? (
        <div className="space-y-1 text-sm">
          <p>Aucun assistant connecté.</p>
          <p className="text-muted-foreground text-xs">
            Ajoute le connecteur https://api.sharpit.app/mcp dans ton assistant.
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {assistants.map((assistant) => (
            <AssistantRow
              key={assistant.id}
              assistant={assistant}
              busy={busyId !== null}
              onRevoke={() => void revoke(assistant)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
