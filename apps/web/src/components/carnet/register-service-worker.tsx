'use client';

import { useEffect } from 'react';

/**
 * A failed registration is left unsaid: the next visit tries again, and the page works without the
 * worker. Uncaught, a dropped fetch of `sw.js` reached Sentry as an unhandled rejection
 * (SHARPIT-WEBAPP-D, 2026-12-15) while the file was served fine.
 */
export function registerServiceWorker(
  container: Pick<ServiceWorkerContainer, 'register'>,
): Promise<void> {
  return container.register('/sw.js', { scope: '/' }).then(
    () => undefined,
    () => undefined,
  );
}

/**
 * Registers the carnet's service worker (ADR-145): what makes it installable and gives it a
 * page to show offline. The worker caches no reading; on its first activation it also drops the
 * caches the old web app's worker left behind (ADR-072).
 */
export function RegisterServiceWorker() {
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      void registerServiceWorker(navigator.serviceWorker);
    }
  }, []);

  return null;
}
