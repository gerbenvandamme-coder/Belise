'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

type PhotoConsentCheckboxProps = {
  /** Null zolang de klant niet ingelogd is. */
  userId: string | null;
  checked: boolean;
  onChange: (checked: boolean) => void;
};

/**
 * Fototoestemming bij het boeken. De database zet een aangevinkt vakje in het profiel. Wie al
 * toestemming gaf, krijgt de vraag niet opnieuw; intrekken kan bij Mijn gegevens.
 */
export default function PhotoConsentCheckbox({ userId, checked, onChange }: PhotoConsentCheckboxProps) {
  const [alreadyGiven, setAlreadyGiven] = useState(false);

  useEffect(() => {
    if (!userId) {
      setAlreadyGiven(false);
      return;
    }
    let cancelled = false;
    supabase
      .from('client_own_profile')
      .select('photo_consent')
      .eq('id', userId)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled) setAlreadyGiven(data?.photo_consent === true);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (alreadyGiven) return null;

  return (
    <label className="flex items-start gap-3 text-sm leading-relaxed text-primary/80">
      <input
        name="photoSocialConsent"
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 rounded border-taupe/60 accent-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      />
      <span>
        Belise mag foto&apos;s van mijn resultaat tonen in het portfolio op deze site en op Instagram.
        (optioneel, je kunt dit altijd intrekken bij Mijn gegevens in je account)
      </span>
    </label>
  );
}
