import type { PortfolioEntry } from '@/lib/portfolio';

/**
 * Onthoudt de portfoliofoto waarbij de klant op "Boek iets als dit" tikte, zodat ze als
 * inspiratiefoto meegaat met de boeking. localStorage: een oude inloglink uit de mail opent een nieuw tabblad.
 */
const STORAGE_KEY = 'belise.inspiration';
const MAX_AGE_MS = 2 * 60 * 60 * 1000;

export type Inspiration = { src: string; title: string };

export function saveInspiration({ src, title }: Pick<PortfolioEntry, 'src' | 'title'>): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ src, title, savedAt: Date.now() }));
  } catch {
    // Opslag geblokkeerd (privémodus): de klant kan de foto zelf toevoegen.
  }
}

export function clearInspiration(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Niets te wissen.
  }
}

export function loadInspiration(): Inspiration | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const { src, title, savedAt } = JSON.parse(raw) as Partial<Inspiration & { savedAt: number }>;
    if (
      typeof src !== 'string' ||
      typeof title !== 'string' ||
      typeof savedAt !== 'number' ||
      Date.now() - savedAt > MAX_AGE_MS
    ) {
      clearInspiration();
      return null;
    }
    return { src, title };
  } catch {
    return null;
  }
}

/** Haalt de foto op als bestand, klaar om mee te uploaden. Null als dat niet lukt. */
export async function fetchInspirationFile({ src, title }: Inspiration): Promise<File | null> {
  try {
    const response = await fetch(src);
    if (!response.ok) return null;
    const blob = await response.blob();
    return blob.type.startsWith('image/') ? new File([blob], title, { type: blob.type }) : null;
  } catch {
    return null;
  }
}
