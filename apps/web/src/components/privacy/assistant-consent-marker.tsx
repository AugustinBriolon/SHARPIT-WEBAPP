'use client';

import { useEffect } from 'react';
import { postAssistantConsent } from '@/client/query/fetchers/privacy';

let markedClientId: string | null = null;

/**
 * Posts the `client_id` of the OAuth request once per page load (React may run the effect
 * twice). Never blocks the consent screen: a failure only keeps a revoked assistant out.
 */
export async function markAssistantConsent(
  search: string,
  post: (clientId: string) => Promise<void>,
): Promise<void> {
  const clientId = new URLSearchParams(search).get('client_id');
  if (!clientId || clientId === markedClientId) {
    return;
  }
  markedClientId = clientId;
  try {
    await post(clientId);
  } catch (error) {
    console.warn('[oauth-consent] consent not recorded', (error as Error)?.message);
  }
}

/** Tells SharpIt the athlete is consenting again to this assistant (ADR-167). */
export function AssistantConsentMarker() {
  useEffect(() => {
    void markAssistantConsent(window.location.search, postAssistantConsent);
  }, []);
  return null;
}
