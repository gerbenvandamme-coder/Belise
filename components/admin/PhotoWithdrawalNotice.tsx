'use client';

import { useEffect, useState } from 'react';
import { adminHref } from '@/lib/admin/nav';
import { FOCUS_RING } from '@/lib/admin/ui';
import { supabase } from '@/lib/supabase';

type Withdrawal = { id: string; full_name: string };

/** Klanten die hun fototoestemming introkken: het portfolio is al aangepast, Instagram moet met de hand. */
export default function PhotoWithdrawalNotice() {
  const [open, setOpen] = useState<Withdrawal[]>([]);
  const [failedId, setFailedId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    supabase
      .from('admin_profiles')
      .select('id, full_name')
      .eq('photo_withdrawal_open', true)
      .order('photo_consent_at')
      .then(({ data }) => {
        if (!cancelled) setOpen(data ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function markDone(id: string) {
    setFailedId(null);
    const { error } = await supabase.from('profiles').update({ photo_withdrawal_open: false }).eq('id', id);
    if (error) {
      setFailedId(id);
      return;
    }
    setOpen((previous) => previous.filter((item) => item.id !== id));
  }

  if (open.length === 0) return null;

  return (
    <section aria-label="Ingetrokken fototoestemming" className="mt-4 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-900">
      <ul className="divide-y divide-red-900/10">
        {open.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
            <p className="min-w-0 flex-1 basis-60">
              <a href={adminHref('klanten', item.id)} className={`font-medium underline underline-offset-4 ${FOCUS_RING}`}>
                {item.full_name}
              </a>{' '}
              wil niet meer dat je foto&apos;s deelt. Gekoppelde portfoliofoto&apos;s zijn al offline.
              Kijk na of er nog andere in het portfolio of op
              Instagram staan en haal ze weg.
              {failedId === item.id && <span role="alert"> Opslaan mislukt. Probeer opnieuw.</span>}
            </p>
            <button
              type="button"
              onClick={() => void markDone(item.id)}
              className={`inline-flex min-h-12 items-center rounded-full border border-red-900/30 px-5 font-medium hover:bg-red-100 ${FOCUS_RING}`}
            >
              Gedaan
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
