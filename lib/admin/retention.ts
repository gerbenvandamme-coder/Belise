'use client';

import { supabase } from '@/lib/supabase';
import { BOOKING_BUCKET } from '@/lib/supabaseStorage';
import { eraseClient } from '@/lib/admin/eraseClient';
import { toDateKey } from '@/lib/schedule';

/**
 * Bewaartermijnen uit de privacyverklaring (26/11/2026):
 * - foto's bij een boeking: 12 maanden na de afspraak;
 * - account, afspraken, salonnotities en no-shows: 3 jaar na de laatste afspraak;
 * - klanten zonder account: naam, nummer, mailadres en opmerkingen, 3 jaar na de afspraak.
 *
 * De opkuis draait in de browser van de beheerder, met haar eigen rechten (RLS),
 * hoogstens één keer per dag wanneer /admin geopend wordt. Zo is er geen service-sleutel nodig.
 */
export const BOOKING_PHOTO_MONTHS = 12;
export const INACTIVE_CLIENT_YEARS = 3;

const LAST_RUN_KEY = 'retention_last_run';

function dateKeyMonthsAgo(months: number): string {
  const date = new Date();
  date.setMonth(date.getMonth() - months);
  return toDateKey(date);
}

export type RetentionResult = { photosRemoved: number; clientsErased: number } | null;

/** Aantal klanten dat per keer opgehaald wordt. */
const CLIENT_BATCH = 200;

/**
 * True als de klant zeker geen afspraak meer had sinds de grens. Bij een fout: false.
 * Per klant gecontroleerd: een lijst van alle recente afspraken wordt door de database
 * afgekapt (standaard 1000 rijen), waardoor een actieve klant inactief kan lijken.
 */
async function isInactive(clientId: string, cutoff: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('bookings')
    .select('id')
    .eq('client_id', clientId)
    .gte('booking_date', cutoff)
    .limit(1);
  return !error && data !== null && data.length === 0;
}

/**
 * Draait de opkuis als die vandaag nog niet liep. Geeft null als er niets moest gebeuren.
 * Loopt er iets mis, dan blijft de laatste datum staan en probeert de volgende opening opnieuw.
 */
export async function runRetentionCleanup(): Promise<RetentionResult> {
  const today = toDateKey(new Date());
  const { data: lastRun, error: lastRunError } = await supabase
    .from('site_settings')
    .select('value')
    .eq('key', LAST_RUN_KEY)
    .maybeSingle();
  if (lastRunError || lastRun?.value === today) return null;

  let photosRemoved = 0;
  let clientsErased = 0;
  let complete = true;

  // 1. Foto's bij boekingen ouder dan 12 maanden. Enkel boekingen die nog een foto hebben.
  const { data: oldBookings, error: oldBookingsError } = await supabase
    .from('bookings')
    .select('id, reference_now_path, inspiration_path')
    .lt('booking_date', dateKeyMonthsAgo(BOOKING_PHOTO_MONTHS))
    .or('reference_now_path.not.is.null,inspiration_path.not.is.null')
    .order('booking_date', { ascending: true })
    .limit(200);
  if (oldBookingsError) complete = false;
  for (const booking of oldBookings ?? []) {
    const paths = [booking.reference_now_path, booking.inspiration_path].filter(
      (path): path is string => Boolean(path),
    );
    const { error: removeError } = await supabase.storage.from(BOOKING_BUCKET).remove(paths);
    if (removeError) {
      complete = false;
      continue;
    }
    const { error: updateError } = await supabase
      .from('bookings')
      .update({ reference_now_path: null, inspiration_path: null })
      .eq('id', booking.id);
    if (updateError) complete = false;
    photosRemoved += paths.length;
  }

  // 2. Klanten zonder afspraak in de laatste 3 jaar, en zelf ouder dan 3 jaar.
  const clientCutoff = dateKeyMonthsAgo(INACTIVE_CLIENT_YEARS * 12);
  for (let offset = 0; ; ) {
    const { data: clients, error: clientsError } = await supabase
      .from('admin_profiles')
      .select('id')
      .eq('role', 'client')
      .lt('created_at', clientCutoff)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(offset, offset + CLIENT_BATCH - 1);
    if (clientsError) complete = false;
    if (!clients || clients.length === 0) break;
    let erasedHere = 0;
    for (const client of clients) {
      if (!(await isInactive(client.id, clientCutoff))) continue;
      try {
        await eraseClient(client.id);
        erasedHere += 1;
      } catch {
        complete = false;
      }
    }
    clientsErased += erasedHere;
    // Gewiste klanten vallen uit de lijst, dus de volgende pagina schuift evenveel op.
    offset += clients.length - erasedHere;
    if (clients.length < CLIENT_BATCH) break;
  }

  // 3. Klanten zonder account die de salon zelf inplande.
  const { data: guestsErased, error: guestError } = await supabase.rpc('erase_old_guests');
  if (guestError) complete = false;
  clientsErased += guestsErased ?? 0;

  if (complete) {
    await supabase
      .from('site_settings')
      .upsert({ key: LAST_RUN_KEY, value: today }, { onConflict: 'key' });
  }
  return { photosRemoved, clientsErased };
}
