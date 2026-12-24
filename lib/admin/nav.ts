'use client';

import { useCallback, useEffect, useState } from 'react';

/**
 * De open tab staat in de URL (/admin#klanten, /admin#klanten/<id>). Zo werken de terugknop,
 * herladen en een bladwijzer. Een hash wordt nooit naar de server gestuurd.
 */
export type AdminTabId =
  | 'agenda'
  | 'beschikbaarheid'
  | 'klanten'
  | 'portfolio'
  | 'behandelingen'
  | 'website'
  | 'todo';

const TAB_IDS: readonly AdminTabId[] = [
  'agenda',
  'beschikbaarheid',
  'klanten',
  'portfolio',
  'behandelingen',
  'website',
  'todo',
];

export type AdminRoute = { tab: AdminTabId; detail: string | null };

export function parseHash(hash: string): AdminRoute {
  const [tab, detail] = hash.replace(/^#/, '').split('/');
  const known = TAB_IDS.find((id) => id === tab);
  return known ? { tab: known, detail: detail || null } : { tab: 'agenda', detail: null };
}

export function adminHref(tab: AdminTabId, detail?: string): string {
  return detail ? `#${tab}/${detail}` : `#${tab}`;
}

const UNSAVED_QUESTION = 'Je hebt wijzigingen die nog niet opgeslagen zijn. Toch weggaan?';
let unsaved = false;

/** Vraagt een bevestiging voor de gebruiker weggaat van een formulier met niet-opgeslagen tekst. */
export function useUnsavedGuard(dirty: boolean) {
  useEffect(() => {
    unsaved = dirty;
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => {
      unsaved = false;
      window.removeEventListener('beforeunload', warn);
    };
  }, [dirty]);
}

/** Ga na het opslaan naar een andere plek in het beheer, zonder de vraag over niet-opgeslagen tekst. */
export function goToAfterSave(href: string) {
  unsaved = false;
  window.location.hash = href;
}

export function useAdminRoute(): AdminRoute {
  const [route, setRoute] = useState<AdminRoute>({ tab: 'agenda', detail: null });

  const sync = useCallback((event?: HashChangeEvent) => {
    if (event && unsaved) {
      if (!window.confirm(UNSAVED_QUESTION)) {
        // Zet het adres terug zonder een nieuwe hashchange uit te lokken.
        window.history.pushState(null, '', new URL(event.oldURL).hash || '#agenda');
        return;
      }
      unsaved = false;
    }
    setRoute(parseHash(window.location.hash));
    if (event) window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  useEffect(() => {
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, [sync]);

  return route;
}
