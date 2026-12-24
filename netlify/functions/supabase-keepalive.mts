/**
 * Geplande functie (1× per dag, zie netlify.toml).
 *
 * Supabase pauzeert een gratis project na een week met weinig activiteit. In rustige periodes
 * (vakantie, feestdagen) kan dat bij de salon gebeuren; dan werkt boeken niet meer.
 * Deze functie leest één publieke rij (de behandelingen, die iedereen mag lezen) met de
 * publieke anon-sleutel. Er worden geen persoonsgegevens gelezen of verstuurd.
 *
 * Op een betaald Supabase-plan wordt niet gepauzeerd; dan mag deze functie weg.
 */
export default async function handler(): Promise<Response> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) {
    console.log('[keepalive] Supabase-sleutels ontbreken nog; niets gedaan.');
    return new Response('skipped', { status: 200 });
  }

  const res = await fetch(`${url.replace(/\/$/, '')}/rest/v1/services?select=id&limit=1`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });

  console.log(`[keepalive] Supabase antwoordde met status ${res.status}.`);
  return new Response(res.ok ? 'ok' : 'error', { status: res.ok ? 200 : 502 });
}
