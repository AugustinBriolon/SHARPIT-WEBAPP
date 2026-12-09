'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/**
 * The landing's scroll motion, loaded on the first scroll: GSAP and every trigger stay out of the
 * first load (Lighthouse counted ~2 s of main thread and 46 KB for sections nobody sees before
 * scrolling). A page that opens already scrolled starts it at once. Reverted on unmount.
 */
export function LandingMotion({ children }: { children: ReactNode }) {
  const scope = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let stop: (() => void) | undefined;
    let unmounted = false;
    const start = () => {
      void import('./landing-scroll-motion').then(({ startLandingMotion }) => {
        if (!unmounted && scope.current) {
          stop = startLandingMotion(scope.current);
        }
      });
    };
    if (window.scrollY > 0) {
      start();
    } else {
      window.addEventListener('scroll', start, { once: true, passive: true });
    }
    return () => {
      unmounted = true;
      window.removeEventListener('scroll', start);
      stop?.();
    };
  }, []);

  return (
    <div ref={scope} className="bg-background min-h-screen" data-landing-motion>
      {children}
    </div>
  );
}
