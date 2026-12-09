'use client';

import { useRef, type ReactNode } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(useGSAP, ScrollTrigger);

// The opening (title lines, what stands around them) plays in CSS from the first paint
// (globals.css); only the scroll reveals below run here.
const EASE = 'expo.out';

/**
 * What sits further down enters a few at a time as it scrolls into view. The starting state is
 * set now, not on arrival: set on arrival, an element already on screen would vanish to enter.
 */
function animateReveals(scope: HTMLElement) {
  const reveals = gsap.utils.toArray<HTMLElement>('[data-help-reveal]', scope);
  if (!reveals.length) {
    return;
  }
  // Only what is still below the screen waits: what the visitor already sees never blinks out.
  const below = reveals.filter(
    (element) => element.getBoundingClientRect().top > window.innerHeight,
  );
  if (!below.length) {
    return;
  }
  gsap.set(below, { autoAlpha: 0, y: 24 });
  ScrollTrigger.batch(below, {
    start: 'top 92%',
    once: true,
    onEnter: (batch) =>
      gsap.to(batch, {
        autoAlpha: 1,
        y: 0,
        ease: EASE,
        duration: 0.9,
        // A long batch (a reload far down the page) still lands at once: the stagger is capped.
        stagger: Math.min(0.08, 0.5 / batch.length),
      }),
  });
}

/**
 * The help centre's motion, in the landing's spirit and over server-rendered markup (data
 * attributes only). Nothing moves under Reduce Motion, every page reads complete without script,
 * and every animation is reverted on unmount. Keyed by page, so each navigation plays it again.
 */
export function HelpMotion({ children }: { children: ReactNode }) {
  const scope = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const root = scope.current;
      if (!root) {
        return;
      }
      gsap.matchMedia(scope).add('(prefers-reduced-motion: no-preference)', () => {
        animateReveals(root);
        // The brand faces change line heights once they load: measure the triggers again.
        document.fonts.ready.then(() => ScrollTrigger.refresh());
      });
    },
    { scope },
  );

  return (
    <div ref={scope} data-help-motion>
      {children}
    </div>
  );
}
