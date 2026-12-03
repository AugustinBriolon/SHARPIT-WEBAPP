/**
 * Privacy client fetchers.
 * Export (blob) and delete keep special semantics — not generic sendJson UX.
 */

import { sendJson } from '@/client/query/send-json';
import { apiFetch } from '@sharpit/ui/client/query/api-fetch';

export async function postPrivacyConsent(body: Record<string, unknown>): Promise<unknown> {
  return sendJson('/api/privacy/consent', 'POST', body);
}

export async function downloadPrivacyExport(): Promise<Blob> {
  const response = await apiFetch('/api/privacy/export');
  if (!response.ok) {
    throw new Error('Export impossible');
  }
  return response.blob();
}

export async function deletePrivacyAccount(): Promise<void> {
  const response = await apiFetch('/api/privacy/delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirmation: 'SUPPRIMER' }),
  });
  if (!response.ok) {
    throw new Error('Suppression impossible');
  }
}

/** `revoke_failed` when SharpIt could not record it: the assistant may still read, and the athlete must know. */
export async function revokeConnectedAssistant(id: string): Promise<'revoked' | 'revoke_failed'> {
  const response = await apiFetch(`/api/v1/connected-assistants/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  // 404: already gone from this athlete's list, which is what they asked for.
  if (response.ok || response.status === 404) {
    return 'revoked';
  }
  if (response.status === 502) {
    return 'revoke_failed';
  }
  throw new Error('Retrait impossible');
}

/** The athlete opened the consent page for this assistant: lets a revoked one back in (ADR-167). */
export async function postAssistantConsent(clientId: string): Promise<void> {
  const response = await apiFetch('/api/v1/connected-assistants/consent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId }),
  });
  if (!response.ok) {
    throw new Error(`consent ${response.status}`);
  }
}
