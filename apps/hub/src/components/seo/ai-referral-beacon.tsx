'use client';

import { useEffect } from 'react';
import { API_ORIGIN } from '@sharpit/app/lib/hosts/api-origin';
import { aiReferralSource } from '@sharpit/app/lib/seo/ai-referrals';

const PRODUCTION_HOST = 'sharpit.app';

/**
 * Tells `api.` once that this visit came from an AI assistant (ADR-195): the assistant and the
 * landing page, nothing else — no cookie, no id. Mounted in the root layout, so a visit counts
 * once, on the page it arrived on. Previews and local runs send nothing.
 */
export function AiReferralBeacon() {
  useEffect(() => {
    if (window.location.hostname !== PRODUCTION_HOST) {
      return;
    }
    const utmSource = new URLSearchParams(window.location.search).get('utm_source');
    const source = aiReferralSource(document.referrer, utmSource);
    if (source) {
      // text/plain keeps it a simple request: no preflight, nothing for the page to wait on.
      navigator.sendBeacon(
        `${API_ORIGIN}/api/v1/ai-referrals`,
        new Blob([JSON.stringify({ source, path: window.location.pathname })], {
          type: 'text/plain',
        }),
      );
    }
  }, []);
  return null;
}
