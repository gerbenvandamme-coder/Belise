import { createPublicSupabase } from '@/lib/supabasePublic';

/** Tekst van de mededeling, of null als ze uit staat, leeg is of niet geladen kan worden. */
async function fetchAnnouncement(): Promise<string | null> {
  const client = createPublicSupabase();
  if (!client) return null;
  try {
    const { data, error } = await client
      .from('site_settings')
      .select('key, value')
      .in('key', ['announcement_enabled', 'announcement_text']);
    if (error || !data) return null;
    const enabled = data.find((row) => row.key === 'announcement_enabled')?.value === 'true';
    const text = data.find((row) => row.key === 'announcement_text')?.value.trim() ?? '';
    return enabled && text ? text : null;
  } catch {
    return null;
  }
}

/**
 * Mededelingsbanner bovenaan de site, beheerd in /admin (public.site_settings).
 * Komt mee met de pagina van de server: achteraf laden zou de hele pagina omlaag duwen.
 */
export default async function AnnouncementBanner() {
  const text = await fetchAnnouncement();
  if (!text) return null;

  return (
    <aside
      aria-label="Mededeling"
      className="bg-primary px-4 py-2.5 text-center text-sm font-medium tracking-wide text-canvas"
    >
      {text}
    </aside>
  );
}
