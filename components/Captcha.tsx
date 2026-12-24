'use client';

import { useEffect, useRef, useState } from 'react';
import { CAPTCHA_ENABLED, CAPTCHA_SITE_KEY } from '@/lib/captcha';

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

type Turnstile = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

let scriptPromise: Promise<Turnstile> | null = null;

function loadTurnstile(): Promise<Turnstile> {
  scriptPromise ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () =>
      window.turnstile ? resolve(window.turnstile) : reject(new Error('Turnstile ontbreekt'));
    script.onerror = () => reject(new Error('Turnstile laadt niet'));
    document.head.appendChild(script);
  }).catch((error) => {
    scriptPromise = null; // een volgende poging mag opnieuw laden
    throw error;
  });
  return scriptPromise;
}

type CaptchaProps = {
  /** Krijgt het bewijs, of null zodra het vervalt. Een bewijs werkt één keer. */
  onToken: (token: string | null) => void;
};

/**
 * Botcontrole bij het inloggen. Zonder sitesleutel toont dit niets.
 * Geef na elke poging een nieuwe `key` mee, want Supabase aanvaardt een bewijs maar één keer.
 */
export default function Captcha({ onToken }: CaptchaProps) {
  const holder = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!CAPTCHA_ENABLED) return;
    let cancelled = false;
    let turnstile: Turnstile | null = null;
    let widgetId: string | null = null;

    loadTurnstile()
      .then((loaded) => {
        if (cancelled || !holder.current) return;
        turnstile = loaded;
        widgetId = loaded.render(holder.current, {
          sitekey: CAPTCHA_SITE_KEY,
          language: 'nl',
          theme: 'light',
          size: 'flexible',
          callback: (token: string) => {
            setFailed(false);
            onToken(token);
          },
          'expired-callback': () => onToken(null),
          'error-callback': () => {
            onToken(null);
            setFailed(true);
          },
        });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
      if (turnstile && widgetId) turnstile.remove(widgetId);
      onToken(null);
    };
  }, [onToken]);

  if (!CAPTCHA_ENABLED) return null;
  return (
    <div>
      <div ref={holder} />
      {failed && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          De controle tegen spam laadt niet. Zet een adblocker even uit en herlaad de pagina.
        </p>
      )}
    </div>
  );
}
