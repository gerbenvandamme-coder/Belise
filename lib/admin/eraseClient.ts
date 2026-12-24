'use client';

import { supabase } from '@/lib/supabase';
import { BOOKING_BUCKET } from '@/lib/supabaseStorage';
import { PORTFOLIO_BUCKET } from '@/lib/portfolio';

const LIST_PAGE = 1000;

/** Alle namen in een map, ook als het er meer zijn dan één pagina. */
async function listNames(folder: string): Promise<string[]> {
  const names: string[] = [];
  for (let offset = 0; ; offset += LIST_PAGE) {
    const { data, error } = await supabase.storage
      .from(BOOKING_BUCKET)
      .list(folder, { limit: LIST_PAGE, offset });
    if (error) throw error;
    names.push(...(data ?? []).map((entry) => entry.name));
    if ((data ?? []).length < LIST_PAGE) return names;
  }
}

/**
 * Alle foto's in de map van de klant: {client_id}/{booking_id}/{bestand}.
 * We lezen de map zelf, want een foto van een mislukte boeking staat niet in de tabel bookings.
 */
async function clientPhotoPaths(clientId: string): Promise<string[]> {
  const paths: string[] = [];
  for (const bookingId of await listNames(clientId)) {
    const files = await listNames(`${clientId}/${bookingId}`);
    paths.push(...files.map((name) => `${clientId}/${bookingId}/${name}`));
  }
  return paths;
}

async function removeFiles(bucket: string, paths: string[]) {
  for (let start = 0; start < paths.length; start += LIST_PAGE) {
    const { error } = await supabase.storage.from(bucket).remove(paths.slice(start, start + LIST_PAGE));
    if (error) throw error;
  }
}

/**
 * Wist alles van een klant: foto's in de opslag, afspraken, portfoliofoto's en het account.
 * Eerst de bestanden: lukt dat niet, dan blijft het account staan en kan het opnieuw geprobeerd
 * worden. Omgekeerd zouden er foto's achterblijven die niemand nog terugvindt. Gooit bij een fout.
 */
export async function eraseClient(clientId: string): Promise<void> {
  const { data: portfolio, error: portfolioError } = await supabase
    .from('portfolio_items')
    .select('image_path')
    .eq('client_id', clientId);
  if (portfolioError) throw portfolioError;

  await removeFiles(BOOKING_BUCKET, await clientPhotoPaths(clientId));
  await removeFiles(
    PORTFOLIO_BUCKET,
    (portfolio ?? []).map((item) => item.image_path),
  );

  const { error } = await supabase.rpc('admin_delete_client', { p_client_id: clientId });
  if (error) throw error;
}
