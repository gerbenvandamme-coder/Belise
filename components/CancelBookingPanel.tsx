'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { BookingRow } from '@/lib/database.types';

/**
 * Herroepingsfunctie (art. VI.61/2 WER).
 *
 * Stap 1: een duidelijk benoemde knop "Afspraak herroepen of annuleren".
 * Stap 2: de klant ziet naam, afspraak en het e-mailadres voor de bevestiging en bevestigt met
 *         "Herroeping bevestigen".
 * Daarna: de afspraak staat op geannuleerd en er gaat een bevestiging per e-mail naar de klant
 *         (duurzame drager) en een melding naar de salon, via de Edge Function notify-cancellation.
 *
 * Herroepen of annuleren is altijd kosteloos. Er zit bewust geen extra drempel in.
 */

const FOCUS_RING =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

type Step = 'idle' | 'confirm' | 'busy' | 'done' | 'error';

export default function CancelBookingPanel({
  booking,
  bookingLabel,
  onCancelled,
}: {
  booking: BookingRow;
  bookingLabel: string;
  onCancelled: (updated: BookingRow) => void;
}) {
  const [step, setStep] = useState<Step>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const [identity, setIdentity] = useState<{ name: string; email: string } | null>(null);
  const [mailSent, setMailSent] = useState(true);
  const [doneAt, setDoneAt] = useState<string | null>(null);

  useEffect(() => {
    if (step !== 'confirm' || identity) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase.auth.getUser();
      const user = data.user;
      if (!user || cancelled) return;
      const { data: profile } = await supabase
        .from('client_own_profile')
        .select('full_name')
        .maybeSingle();
      if (cancelled) return;
      setIdentity({
        name: (profile as { full_name?: string } | null)?.full_name ?? '',
        email: user.email ?? '',
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [step, identity]);

  async function confirm() {
    setStep('busy');
    setMessage(null);

    const { data, error } = await supabase.rpc('client_cancel_booking', { p_booking_id: booking.id });
    if (error || !data) {
      setStep('error');
      setMessage(
        error?.message && (error.code === 'P0001' || error.code === 'P0002')
          ? error.message
          : 'Herroepen lukte niet. Probeer opnieuw of stuur de salon een bericht via WhatsApp.',
      );
      return;
    }

    // Bevestiging per e-mail. Lukt die niet, dan blijft de herroeping wel geldig.
    const { error: mailError } = await supabase.functions.invoke('notify-cancellation', {
      body: { booking_id: booking.id },
    });
    setMailSent(!mailError);
    setDoneAt(new Date().toLocaleString('nl-BE', { dateStyle: 'long', timeStyle: 'short' }));
    setStep('done');
    onCancelled(data as BookingRow);
  }

  if (step === 'done') {
    return (
      <div role="status" className="mt-5 rounded-2xl border border-taupe/40 bg-canvas p-4 text-sm text-primary/80">
        <p className="font-medium text-primary">Je afspraak is herroepen.</p>
        <p className="mt-1">
          Ontvangen op {doneAt}. {mailSent
            ? 'Je krijgt een bevestiging per e-mail.'
            : 'De bevestigingsmail kon niet verstuurd worden; bewaar deze melding of neem een schermafbeelding. De salon ziet je herroeping wel.'}
        </p>
      </div>
    );
  }

  if (step === 'idle') {
    return (
      <button
        type="button"
        onClick={() => setStep('confirm')}
        className={`mt-5 inline-flex items-center rounded-full border border-taupe/60 px-4 py-2 text-sm font-medium text-primary transition-colors hover:border-accent hover:text-accent-dark ${FOCUS_RING}`}
      >
        Afspraak herroepen of annuleren
      </button>
    );
  }

  return (
    <div className="mt-5 rounded-2xl border border-taupe/40 bg-canvas p-4 text-sm text-primary/80">
      <p className="font-medium text-primary">Afspraak herroepen</p>
      <p className="mt-1">Herroepen of annuleren is kosteloos. Controleer je gegevens:</p>
      <dl className="mt-3 grid grid-cols-[auto,1fr] gap-x-4 gap-y-1">
        <dt className="text-primary/60">Naam</dt>
        <dd>{identity?.name || '...'}</dd>
        <dt className="text-primary/60">Afspraak</dt>
        <dd>{bookingLabel}</dd>
        <dt className="text-primary/60">Referentie</dt>
        <dd className="font-mono text-xs">{booking.id.slice(0, 8)}</dd>
        <dt className="text-primary/60">Bevestiging naar</dt>
        <dd>{identity?.email || '...'}</dd>
      </dl>

      {message && (
        <p role="alert" className="mt-3 text-red-700">
          {message}
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={confirm}
          disabled={step === 'busy'}
          className={`inline-flex items-center rounded-full bg-accent px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-dark disabled:bg-accent/40 ${FOCUS_RING}`}
        >
          {step === 'busy' ? 'Bezig...' : 'Herroeping bevestigen'}
        </button>
        <button
          type="button"
          onClick={() => {
            setStep('idle');
            setMessage(null);
          }}
          disabled={step === 'busy'}
          className={`inline-flex items-center rounded-full px-4 py-2 text-sm text-primary/70 hover:text-primary ${FOCUS_RING}`}
        >
          Terug
        </button>
      </div>
    </div>
  );
}
