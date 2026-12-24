'use client';

import { supabase } from '@/lib/supabase';
import type { AdminProfileRow, BookingRow, ServiceRow } from '@/lib/database.types';
import { LENGTH_OPTIONS, type LengthOption } from '@/lib/treatments';

export type Contact = { name: string; phone: string | null; email: string | null };

/** Wie komt er? Een klant met account, een gast die de salon zelf inplande, of iemand die gewist is. */
export function contactOf(booking: BookingRow, profile: AdminProfileRow | undefined): Contact {
  if (profile) return { name: profile.full_name, phone: profile.phone, email: profile.email };
  return {
    name: booking.guest_name ?? 'Gewiste klant',
    phone: booking.guest_phone,
    email: booking.guest_email,
  };
}

export type MailKind = 'confirmed' | 'moved' | 'salon_cancelled';
export type MailResult = { text: string; failed: boolean };

/** Verstuurt de mail naar de klant en geeft de zin terug die de salon te zien krijgt. */
export async function mailClient(
  bookingId: string,
  kind: MailKind,
  email: string | null,
): Promise<MailResult> {
  if (!email) {
    return { text: 'Er is geen mailadres: laat het de klant zelf weten.', failed: false };
  }
  const { data, error } = await supabase.functions.invoke('notify-booking', {
    body: { booking_id: bookingId, kind },
  });
  if (error) {
    return { text: 'De mail naar de klant is niet verstuurd: laat het zelf even weten.', failed: true };
  }
  return { text: data?.skipped ? '' : 'De klant kreeg een mail.', failed: false };
}

type LengthEntry = {
  price_euro: number;
  active_duration_min: number;
  processing_duration_min?: number;
};
export type LengthPricing = Record<LengthOption, LengthEntry>;

export function readLengthPricing(value: ServiceRow['length_pricing']): LengthPricing | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return LENGTH_OPTIONS.every((length) => length in value)
    ? (value as unknown as LengthPricing)
    : null;
}

/** Prijs en totale duur van een behandeling, zoals de database ze straks ook berekent. */
export function priceOf(
  service: ServiceRow,
  length: LengthOption | null,
): { price: number; minutes: number } | null {
  const pricing = readLengthPricing(service.length_pricing);
  if (!pricing) {
    return {
      price: service.price_euro ?? 0,
      minutes: (service.active_duration_min ?? 0) + service.processing_duration_min,
    };
  }
  if (!length) return null;
  const entry = pricing[length];
  return {
    price: entry.price_euro,
    minutes: entry.active_duration_min + (entry.processing_duration_min ?? 0),
  };
}

export function toMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export function fromMinutes(total: number): string {
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}
