// Supabase Edge Function: mails rond een boeking.
//
//   kind = 'requested'        de klant heeft geboekt  → ontvangstmail naar de klant + melding naar de salon
//   kind = 'confirmed'        de salon bevestigt      → bevestiging naar de klant (duurzame drager, WER)
//   kind = 'moved'            de salon verplaatst     → het nieuwe moment naar de klant
//   kind = 'salon_cancelled'  de salon annuleert      → bericht naar de klant
//
// Klanten zonder account (guest_name) krijgen dezelfde mails als de salon een mailadres noteerde.
// Herroept de klant zelf, dan verstuurt notify-cancellation de mails.
//
// Zelfde secrets als notify-cancellation: RESEND_API_KEY, MAIL_FROM, SALON_NOTIFY_EMAIL.
// Extra (optioneel): SITE_URL, bv. https://www.belisebeauty.be
//
// Uitrollen: supabase functions deploy notify-booking
// (of in het dashboard: Edge Functions → Deploy a new function → deze code plakken).
//
// Wijzigen de voorwaarden op de site (app/algemene-voorwaarden), pas dan ook legalHtml hieronder aan.

import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const SITE_URL = (Deno.env.get('SITE_URL') ?? 'https://www.belisebeauty.be').replace(/\/$/, '');
const KINDS = ['requested', 'confirmed', 'moved', 'salon_cancelled'] as const;
type Kind = (typeof KINDS)[number];
type Treatment = { label?: string; title?: string; price_euro?: number };

/** Een gast heeft geen account, dus geen pagina "Mijn afspraken". */
const practicalHtml = (guest: boolean) => `
  <p><strong>Adres:</strong> Nanovestraat 71 A, 1745 Opwijk<br>
  <strong>Parkeren:</strong> aan de overkant van de straat langs de zijkant, in de Oude Pastoriedreef of langs de weg in de Millenniumstraat.<br>
  <strong>Betalen:</strong> ter plaatse na je behandeling, met Payconiq of cash. Geen voorschot.</p>
  <p>Kun je niet komen? Annuleren is altijd kosteloos. Laat het als het kan minstens 24 uur vooraf weten, via ${guest ? '' : `<a href="${SITE_URL}/account/mijn-afspraken">Mijn afspraken</a> of `}WhatsApp (0488 33 46 95).</p>`;

// Volledige tekst in de mail zelf: een link alleen is geen duurzame gegevensdrager.
const legalHtml = ({ guest, earlyConsent }: { guest: boolean; earlyConsent: boolean }) => `
  <hr style="border:none;border-top:1px solid #ddd;margin:24px 0">
  <div style="font-size:13px;color:#555">
    <p><strong>Je overeenkomst</strong><br>
    Je afspraak is met Lise Vrijders, handelend onder de naam Belise (eenmanszaak), Nanovestraat 71 A, 1745 Opwijk, ondernemingsnummer 1002.326.338, 0488 33 46 95, lisevrijders@outlook.com. De prijs is de totaalprijs; Belise is vrijgesteld van btw (bijzondere vrijstellingsregeling kleine ondernemingen).</p>
    <p><strong>Herroepingsrecht</strong><br>
    Je kunt binnen 14 kalenderdagen na deze bevestiging zonder reden en zonder kosten afzien van je afspraak. Dat kan ${guest ? '' : 'met de knop "Afspraak herroepen of annuleren" onder Mijn afspraken, of '}met een duidelijke verklaring per e-mail of bericht (het formulier hieronder mag, maar hoeft niet). Je bent op tijd als je je verklaring vóór het einde van die termijn verstuurt.</p>
    ${earlyConsent ? `<p>Bij het boeken heb je uitdrukkelijk gevraagd dat je behandeling binnen die 14 dagen mag plaatsvinden en erkend dat je je herroepingsrecht verliest zodra ze volledig is uitgevoerd (art. VI.53, 1°, WER).</p>` : ''}
    <p><strong>Modelformulier voor herroeping</strong><br>
    (dit formulier alleen invullen en terugzenden als je de overeenkomst wilt herroepen)<br>
    – Aan Lise Vrijders (Belise), Nanovestraat 71 A, 1745 Opwijk, lisevrijders@outlook.com:<br>
    – Ik deel u hierbij mede dat ik onze overeenkomst betreffende de levering van de volgende dienst herroep:<br>
    – Besteld op:<br>
    – Naam consument:<br>
    – Adres consument:<br>
    – Handtekening consument (alleen wanneer dit formulier op papier wordt ingediend):<br>
    – Datum:</p>
    <p><strong>Klachten</strong><br>
    Niet tevreden? Laat het liefst binnen 7 dagen na je behandeling weten; dit beperkt je wettelijke rechten niet. Breekt er binnen een week een gelnagel, dan is het herstel gratis. Komen we er samen niet uit, dan kun je terecht bij de Consumentenombudsdienst (consumentenombudsdienst.be).</p>
    <p>Alle voorwaarden: <a href="${SITE_URL}/algemene-voorwaarden">${SITE_URL}/algemene-voorwaarden</a><br>
    Hoe we met je gegevens omgaan: <a href="${SITE_URL}/privacy">${SITE_URL}/privacy</a></p>
  </div>`;

const page = (title: string, body: string) => `
<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;color:#2b2b2b;line-height:1.5">
  <h2 style="font-weight:normal">${title}</h2>
  ${body}
  <p style="font-size:13px;color:#777">Belise · Nanovestraat 71 A, 1745 Opwijk</p>
</div>`;

async function sendMail(to: string, subject: string, html: string) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: Deno.env.get('MAIL_FROM'),
      to: [to],
      reply_to: Deno.env.get('SALON_NOTIFY_EMAIL') || undefined,
      subject,
      html,
    }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}`);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  const authorization = req.headers.get('Authorization');
  if (!authorization) return json({ error: 'auth' }, 401);

  let bookingId: string;
  let kind: Kind;
  try {
    const body = await req.json();
    if (typeof body.booking_id !== 'string' || !KINDS.includes(body.kind)) return json({ error: 'body' }, 400);
    bookingId = body.booking_id;
    kind = body.kind;
  } catch {
    return json({ error: 'body' }, 400);
  }

  // Met de sessie van de gebruiker: RLS en claim_booking_mail() bepalen wat mag.
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authorization } },
  });

  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return json({ error: 'auth' }, 401);

  const { data: booking } = await supabase
    .from('bookings')
    .select('id, client_id, guest_name, guest_email, booking_date, start_time, treatments, total_price, early_performance_consent_at')
    .eq('id', bookingId)
    .maybeSingle();
  if (!booking) return json({ error: 'not_found' }, 404);

  const isGuest = booking.client_id === null;
  const { data: client } = isGuest
    ? { data: { full_name: booking.guest_name ?? '', email: booking.guest_email } }
    : kind === 'requested'
      ? await supabase.from('client_own_profile').select('full_name, email').maybeSingle()
      : await supabase.from('admin_profiles').select('full_name, email').eq('id', booking.client_id).maybeSingle();
  const to = kind === 'requested' ? (userData.user.email ?? client?.email) : client?.email;
  if (!to) return json({ error: 'no_email' }, 409);

  const { data: claimed, error: claimError } = await supabase.rpc('claim_booking_mail', {
    p_booking_id: bookingId,
    p_kind: kind,
  });
  if (claimError) return json({ error: 'claim' }, 500);
  if (!claimed) return json({ ok: true, skipped: true });

  const treatments = (Array.isArray(booking.treatments) ? booking.treatments : []) as Treatment[];
  const lines = treatments.map((t) => {
    const label = t.label ?? t.title ?? 'Behandeling';
    return typeof t.price_euro === 'number' ? `${label} (€ ${t.price_euro})` : label;
  });
  const what = lines.join(', ') || 'Afspraak';
  const day = new Intl.DateTimeFormat('nl-BE', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Brussels',
  }).format(new Date(`${booking.booking_date}T12:00:00Z`));
  const when = `${day} om ${String(booking.start_time).slice(0, 5)}`;
  const total = `€ ${Number(booking.total_price).toLocaleString('nl-BE')}`;
  const name = client?.full_name ?? '';
  const details = `<p><strong>Behandeling:</strong> ${escapeHtml(what)}<br><strong>Datum:</strong> ${escapeHtml(when)}<br><strong>Totaal:</strong> ${escapeHtml(total)}<br><strong>Referentie:</strong> ${escapeHtml(booking.id.slice(0, 8))}</p>`;
  const terms =
    practicalHtml(isGuest) +
    legalHtml({ guest: isGuest, earlyConsent: booking.early_performance_consent_at !== null });
  const hello = `<p>Dag ${escapeHtml(name)},</p>`;

  try {
    if (kind === 'requested') {
      await sendMail(
        to,
        'We hebben je aanvraag bij Belise ontvangen',
        page(
          'Je aanvraag is ontvangen',
          `${hello}<p>Bedankt voor je boeking. Je afspraak staat vast zodra Belise ze bevestigt; je krijgt dan een nieuwe mail.</p>${details}`,
        ),
      );
    } else if (kind === 'confirmed') {
      await sendMail(
        to,
        `Je afspraak bij Belise is bevestigd: ${when}`,
        page('Je afspraak is bevestigd', `${hello}<p>Je afspraak staat vast. Tot dan!</p>${details}${terms}`),
      );
    } else if (kind === 'moved') {
      await sendMail(
        to,
        `Je afspraak bij Belise is verplaatst: ${when}`,
        page(
          'Je afspraak is verplaatst',
          `${hello}<p>Je afspraak heeft een nieuw moment en staat vast. Dit vervangt het vorige moment.</p>${details}${terms}`,
        ),
      );
    } else {
      await sendMail(
        to,
        'Je afspraak bij Belise kan niet doorgaan',
        page(
          'Je afspraak is geannuleerd',
          `${hello}<p>Belise kan je afspraak jammer genoeg niet laten doorgaan. Je betaalt niets.</p>${details}<p>Een nieuw moment kiezen kan via <a href="${SITE_URL}/booking">de website</a> of met een bericht via WhatsApp (0488 33 46 95).</p>`,
        ),
      );
    }
  } catch (error) {
    console.error('[notify-booking]', kind, error);
    return json({ error: 'mail' }, 502);
  }

  await supabase.rpc('mark_booking_mail_sent', { p_booking_id: bookingId, p_kind: kind });

  // Melding naar de salon. Mislukt die, dan staat de aanvraag nog altijd in de agenda.
  const salon = Deno.env.get('SALON_NOTIFY_EMAIL');
  if (kind === 'requested' && salon) {
    try {
      await sendMail(
        salon,
        `Nieuwe aanvraag: ${name}, ${when}`,
        page(
          'Nieuwe aanvraag via de website',
          `<p><strong>${escapeHtml(name)}</strong> vraagt een afspraak aan.</p>${details}<p>Bevestig of annuleer in <a href="${SITE_URL}/admin">je agenda</a>. De klant krijgt daar automatisch een mail van.</p>`,
        ),
      );
    } catch (error) {
      console.error('[notify-booking] salon', error);
    }
  }

  return json({ ok: true });
});
