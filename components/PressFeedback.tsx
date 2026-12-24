'use client';

import { useEffect } from 'react';

const TARGETS = 'button:not(:disabled), a[href], summary';
/** Onder deze duur is een snelle tik met de vinger amper te zien. */
const MIN_PRESS_MS = 110;

/**
 * Drukreactie voor de hele site: een knop, link of kaart zakt in en veert terug bij het loslaten.
 * Bewust geen `:active`: iOS toont die bij een snelle tik niet of te kort. `scale` staat los van
 * `transform`, zodat hover op hetzelfde element blijft werken.
 */
export default function PressFeedback() {
  useEffect(() => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let release: (() => void) | null = null;

    const handleDown = (event: PointerEvent) => {
      release?.();
      if (!event.isPrimary || event.button !== 0 || reduceMotion.matches) return;
      const element = event.target instanceof Element ? event.target.closest<HTMLElement>(TARGETS) : null;
      if (!element) return;

      // Een grote kaart hoeft minder te krimpen dan een kleine knop om even hard te reageren.
      const pressed = element.offsetWidth > 260 ? 0.98 : 0.94;
      const start = performance.now();
      const press = element.animate({ scale: [1, pressed] }, { duration: 90, easing: 'ease-out', fill: 'forwards' });

      release = () => {
        release = null;
        window.setTimeout(
          () => {
            press.cancel();
            element.animate(
              { scale: [pressed, 1 + (1 - pressed) * 0.35, 1] },
              { duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
            );
          },
          Math.max(0, MIN_PRESS_MS - (performance.now() - start)),
        );
      };
    };
    const handleUp = () => release?.();

    document.addEventListener('pointerdown', handleDown);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    window.addEventListener('blur', handleUp);
    return () => {
      release?.();
      document.removeEventListener('pointerdown', handleDown);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      window.removeEventListener('blur', handleUp);
    };
  }, []);

  return null;
}
