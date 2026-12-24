import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/database.types';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** True als de Supabase-sleutels ingesteld zijn. Zonder sleutels werken login en boeken niet. */
export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

if (!isSupabaseConfigured) {
  // Niet gooien: anders faalt de hele build (elke pagina laadt deze module via de layout).
  // De site bouwt dan wel, maar login, boeken en tarieven uit de database werken niet.
  console.error(
    'NEXT_PUBLIC_SUPABASE_URL en NEXT_PUBLIC_SUPABASE_ANON_KEY ontbreken. Stel ze in bij de hosting.',
  );
}

/**
 * Browser-client. De sessie staat in localStorage en bewust niet in cookies: cookies gaan bij elke
 * pagina mee naar de hosting, en het token bevat klantgegevens. De server heeft de sessie niet nodig.
 * Gebruik nooit de service-role key in deze applicatie.
 */
export const supabase = createClient<Database>(
  supabaseUrl || 'https://supabase-niet-geconfigureerd.invalid',
  supabaseAnonKey || 'ontbreekt',
  { auth: { flowType: 'pkce' } },
);

/** Vroegere versies bewaarden de sessie in cookies (sb-…-auth-token). Die ruimen we op. */
if (typeof document !== 'undefined') {
  for (const part of document.cookie.split(';')) {
    const name = part.split('=')[0].trim();
    if (/^sb-.+-auth-token/.test(name)) document.cookie = `${name}=; Max-Age=0; path=/`;
  }
}
