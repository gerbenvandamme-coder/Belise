// Supabase Edge Function: bevestiging van een herroeping (art. VI.61/2 WER).
//
// Wordt door de site aangeroepen nadat een klant een afspraak herroept via client_cancel_booking().
// Stuurt via Resend:
//   1. een bevestiging naar de klant (duurzame drager: e-mail);
//   2. een melding naar de salon.
//
// Secrets (Supabase → Edge Functions → Secrets), nooit in de site of op Netlify:
//   RESEND_API_KEY        sleutel met enkel "Sending access"
//   MAIL_FROM             bv. "Belise <no-reply@belisebeauty.be>"
//   SALON_NOTIFY_EMAIL    bv. lisevrijders@outlook.com
// SUPABASE_URL en SUPABASE_ANON_KEY zet Supabase zelf.
//
// Vereist migratie 13 (20261224_beveiliging_en_rechten.sql); voer die eerst uit.
//
// Uitrollen: supabase functions deploy notify-cancellation
// (of in het dashboard: Edge Functions → Deploy a new function → deze code plakken).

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

type Treatment = { label?: string; title?: string };

async function sendMail(to: string, subject: string, html: string) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from: Deno.env.get('MAIL_FROM'), to: [to], subject, html }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}`);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  const authorization = req.headers.get('Authorization');
  if (!authorization) return json({ error: 'auth' }, 401);

  let bookingId: string | undefined;
  try {
    ({ booking_id: bookingId } = await req.json());
  } catch {
    return json({ error: 'body' }, 400);
  }
  if (!bookingId) return json({ error: 'body' }, 400);

  // Met de sessie van de klant: RLS laat enkel de eigen afspraak zien.
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authorization } },
  });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user?.email) return json({ error: 'auth' }, 401);

  const { data: booking } = await supabase
    .from('bookings')
    .select('id, booking_date, start_time, treatments, status, cancelled_by, cancelled_at')
    .eq('id', bookingId)
    .maybeSingle();

  // Enkel net herroepen afspraken (max. 15 min geleden), zodat de functie niet misbruikt kan worden.
  const recent =
    booking?.cancelled_at && Date.now() - new Date(booking.cancelled_at).getTime() < 15 * 60 * 1000;
  if (!booking || booking.status !== 'cancelled' || booking.cancelled_by !== 'client' || !recent) {
    return json({ error: 'not_cancelled' }, 409);
  }

  // Hoogstens één bevestiging per herroeping: anders kan een klant de mailbox van de salon vullen.
  const { data: claimed, error: claimError } = await supabase.rpc('claim_booking_mail', {
    p_booking_id: bookingId,
    p_kind: 'client_cancelled',
  });
  if (claimError) {
    console.error('[notify-cancellation] claim', claimError.message);
    return json({ error: 'claim' }, 500);
  }
  if (!claimed) return json({ ok: true, skipped: true });

  const { data: profile } = await supabase.from('client_own_profile').select('full_name, phone').maybeSingle();

  const treatments = (Array.isArray(booking.treatments) ? booking.treatments : []) as Treatment[];
  const what = treatments.map((t) => t.label ?? t.title).filter(Boolean).join(', ') || 'Afspraak';
  const when = `${new Intl.DateTimeFormat('nl-BE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Brussels' }).format(new Date(`${booking.booking_date}T12:00:00Z`))} om ${String(booking.start_time).slice(0, 5)}`;
  const received = new Intl.DateTimeFormat('nl-BE', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Brussels' }).format(new Date(booking.cancelled_at!));
  const name = profile?.full_name ?? '';

  const clientHtml = `
<div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:0 auto;color:#2b2b2b;line-height:1.5">
  <h2 style="font-weight:normal">Je herroeping is ontvangen</h2>
  <p>Dag ${escapeHtml(name)},</p>
  <p>We hebben je herroeping goed ontvangen op ${escapeHtml(received)}. Je afspraak is geannuleerd. Er zijn geen kosten.</p>
  <p><strong>Afspraak:</strong> ${escapeHtml(what)}<br><strong>Datum:</strong> ${escapeHtml(when)}<br><strong>Referentie:</strong> ${escapeHtml(booking.id.slice(0, 8))}</p>
  <p>Wil je een nieuwe afspraak? Boek gerust opnieuw via de website.</p>
  <p style="font-size:13px;color:#777">Belise · Nanovestraat 71 A, 1745 Opwijk</p>
</div>`;

  const salonHtml = `
<div style="font-family:Arial,Helvetica,sans-serif;color:#2b2b2b;line-height:1.5">
  <p><strong>${escapeHtml(name)}</strong> heeft een afspraak geannuleerd via de website.</p>
  <p>${escapeHtml(what)}<br>${escapeHtml(when)}<br>Ontvangen op ${escapeHtml(received)}</p>
  <p>Dit plekje is opnieuw vrij in de agenda.</p>
</div>`;

  try {
    await sendMail(user.email, 'Bevestiging: je afspraak bij Belise is geannuleerd', clientHtml);
  } catch (error) {
    console.error('[notify-cancellation]', error);
    return json({ error: 'mail' }, 502);
  }

  await supabase.rpc('mark_booking_mail_sent', { p_booking_id: bookingId, p_kind: 'client_cancelled' });

  // Melding naar de salon. Mislukt die, dan staat de annulering nog altijd in de agenda.
  const salon = Deno.env.get('SALON_NOTIFY_EMAIL');
  if (salon) {
    try {
      await sendMail(salon, `Annulering: ${name} – ${when}`, salonHtml);
    } catch (error) {
      console.error('[notify-cancellation] salon', error);
    }
  }

  return json({ ok: true });
});
