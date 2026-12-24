'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

const FOCUS_RING =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString('nl-BE', { day: 'numeric', month: 'long', year: 'numeric' });

type Consent = { given: boolean; at: string | null };

/** De enige plek waar de klant de fototoestemming geeft of intrekt. De database zet zelf de datum. */
export default function PhotoConsentToggle() {
  const [userId, setUserId] = useState<string | null>(null);
  const [consent, setConsent] = useState<Consent | null>(null);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase.auth.getUser();
      if (!data.user || cancelled) return;
      const { data: profile } = await supabase
        .from('client_own_profile')
        .select('photo_consent, photo_consent_at')
        .eq('id', data.user.id)
        .maybeSingle();
      if (cancelled || !profile) return;
      setUserId(data.user.id);
      setConsent({ given: profile.photo_consent, at: profile.photo_consent_at });
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function change() {
    if (!userId || !consent) return;
    const next = !consent.given;
    setSaving(true);
    setStatus(null);
    const { error } = await supabase.from('profiles').update({ photo_consent: next }).eq('id', userId);
    setSaving(false);
    if (error) {
      setStatus({ kind: 'error', text: 'Opslaan mislukt. Je keuze is niet gewijzigd. Probeer opnieuw.' });
      return;
    }
    setConsent({ given: next, at: new Date().toISOString() });
    setStatus({
      kind: 'ok',
      text: next
        ? 'Bedankt. Je toestemming is bewaard.'
        : 'Je toestemming is ingetrokken. Foto’s die aan je account gekoppeld zijn, staan niet meer in het portfolio. Belise krijgt een melding om de rest en Instagram na te kijken.',
    });
  }

  if (!consent) return null;

  return (
    <section aria-labelledby="fototoestemming-heading" className="mt-8 border-t border-taupe/30 pt-6">
      <h3 id="fototoestemming-heading" className="font-medium text-primary">
        Foto&apos;s van je resultaat
      </h3>
      <p className="mt-2 text-sm leading-relaxed text-primary/75">
        Met je toestemming mag Belise foto&apos;s van je resultaat tonen in het portfolio op deze site
        en op Instagram. Dat is vrijwillig en verandert niets aan je afspraak. Je kunt je keuze hier
        altijd wijzigen.
      </p>
      <p className="mt-3 text-sm text-primary">
        {consent.given
          ? `Je gaf toestemming${consent.at ? ` op ${formatDate(consent.at)}` : ''}.`
          : 'Je geeft nu geen toestemming.'}
      </p>
      <button
        type="button"
        onClick={() => void change()}
        disabled={saving}
        className={`mt-4 inline-flex min-h-11 items-center rounded-full border border-taupe/60 px-6 py-2.5 text-[13px] font-medium text-primary transition-colors hover:border-accent hover:text-accent-dark disabled:opacity-60 ${FOCUS_RING}`}
      >
        {saving ? 'Bewaren…' : consent.given ? 'Toestemming intrekken' : 'Toestemming geven'}
      </button>
      {status && (
        <p
          role={status.kind === 'error' ? 'alert' : 'status'}
          className={`mt-3 text-sm ${status.kind === 'error' ? 'text-red-700' : 'text-accent-dark'}`}
        >
          {status.text}
        </p>
      )}
    </section>
  );
}
