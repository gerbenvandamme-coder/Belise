import { LENGTH_OPTIONS, LENGTH_LABELS, type LengthOption } from '@/lib/treatments';
import type { BookingStatus, Json } from '@/lib/database.types';

export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  pending: 'In afwachting',
  confirmed: 'Bevestigd',
  completed: 'Afgerond',
  cancelled: 'Geannuleerd',
  no_show: 'No-show',
};

export type TreatmentLine = {
  label: string;
  priceEuro: number | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isLengthOption(value: unknown): value is LengthOption {
  return typeof value === 'string' && (LENGTH_OPTIONS as readonly string[]).includes(value);
}

/** Leest de behandelingen uit bookings.treatments. Onbekende vormen geven een lege regel terug, geen fout. */
export function parseTreatments(value: Json): TreatmentLine[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((item): TreatmentLine[] => {
    if (!isRecord(item)) return [];

    const title =
      typeof item.title === 'string' && item.title.trim() ? item.title : 'Onbekende behandeling';
    const label = isLengthOption(item.length) ? `${title} (${LENGTH_LABELS[item.length]})` : title;
    // Boekingen bewaren price_euro (create_booking); priceEuro blijft ondersteund voor oudere rijen.
    const rawPrice = item.price_euro ?? item.priceEuro;
    const priceEuro = typeof rawPrice === 'number' ? rawPrice : null;

    return [{ label, priceEuro }];
  });
}

export function formatEuro(amount: number): string {
  return new Intl.NumberFormat('nl-BE', { style: 'currency', currency: 'EUR' }).format(amount);
}

/** Verwacht 'HH:MM:SS' of 'HH:MM' en geeft 'HH:MM'. */
export function formatTime(time: string): string {
  return time.slice(0, 5);
}

/** Verwacht een datumsleutel 'YYYY-MM-DD'. */
export function formatDate(dateKey: string): string {
  const date = new Date(`${dateKey}T12:00:00`);
  return date.toLocaleDateString('nl-BE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    // Het jaar enkel tonen als het niet het huidige is, zoals in de historiek.
    ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }),
  });
}

/**
 * Nummer zoals klanten het intypen ('0485/44.55.66', '+32 496 77 88 99') naar enkel cijfers
 * met landcode, voor WhatsApp en om te zoeken. Zonder landcode gaan we uit van België.
 */
export function internationalPhone(raw: string): string {
  const compact = raw.replace(/\(0\)/g, '').replace(/[^\d+]/g, '');
  if (compact.startsWith('+')) return compact.slice(1);
  if (compact.startsWith('00')) return compact.slice(2);
  if (compact.startsWith('0')) return `32${compact.slice(1)}`;
  return compact;
}

/** Kleine letters zonder accenten, zodat 'zoe' ook 'Zoë' vindt. */
export function searchable(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
    .toLowerCase();
}

/** 'Vandaag', 'Morgen' of 'Gisteren' voor de weekdag, zodat een dag meteen herkenbaar is. */
export function formatRelativeDate(dateKey: string, todayKey: string): string {
  const days = Math.round(
    (Date.parse(`${dateKey}T12:00:00Z`) - Date.parse(`${todayKey}T12:00:00Z`)) / 86_400_000,
  );
  const prefix = days === 0 ? 'Vandaag, ' : days === 1 ? 'Morgen, ' : days === -1 ? 'Gisteren, ' : '';
  return `${prefix}${formatDate(dateKey)}`;
}

/** Telt dagen op bij een datumsleutel 'YYYY-MM-DD'. */
export function addDays(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
