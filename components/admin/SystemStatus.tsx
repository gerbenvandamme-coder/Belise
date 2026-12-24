'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { CARD_CLASS } from '@/lib/admin/ui';
import type { SystemLogRow } from '@/lib/database.types';

const MOMENT = new Intl.DateTimeFormat('nl-BE', { dateStyle: 'long', timeStyle: 'short' });
/** Zo lang mag een taak stil blijven: de back-up is wekelijks, de controle loopt elke nacht. */
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_AGE_MS: Record<SystemLogRow['kind'], number> = { backup: 8 * DAY_MS, opruiming: 2 * DAY_MS };

type Latest = Record<SystemLogRow['kind'], SystemLogRow | null>;

async function loadLatest(kind: SystemLogRow['kind']): Promise<SystemLogRow | null> {
  const { data, error } = await supabase
    .from('system_log')
    .select('*')
    .eq('kind', kind)
    .order('ran_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

function Line({ label, row, detail }: { label: string; row: SystemLogRow | null; detail?: string }) {
  const late = !row || Date.now() - new Date(row.ran_at).getTime() > MAX_AGE_MS[row.kind];
  return (
    <li className="py-3">
      <p className="text-sm font-medium text-primary">{label}</p>
      <p className={`mt-1 text-sm ${late ? 'text-red-700' : 'text-primary/75'}`}>
        {!row
          ? 'Nog nooit gelopen. Meld dit aan de ontwikkelaar.'
          : `Laatst op ${MOMENT.format(new Date(row.ran_at))}.${late ? ' Dat is te lang geleden; meld dit aan de ontwikkelaar.' : ''}`}
      </p>
      {row && detail && <p className="mt-1 text-sm text-primary/75">{detail}</p>}
    </li>
  );
}

function cleanupDetail(details: Record<string, number>): string {
  const total =
    (details.photos_due ?? 0) +
    (details.orphan_photos ?? 0) +
    (details.clients_due ?? 0) +
    (details.guests_due ?? 0);
  if (total === 0) return 'Er zijn geen gegevens over de bewaartermijn.';
  return `Over de bewaartermijn: ${details.photos_due ?? 0} foto's bij oude afspraken, ${details.orphan_photos ?? 0} foto's zonder afspraak, ${details.clients_due ?? 0} klanten en ${details.guests_due ?? 0} afspraken zonder account. Deze controle telt alleen en wist niets.`;
}

/** Toont of de wekelijkse back-up en de controle van de bewaartermijnen gelopen hebben. */
export default function SystemStatus() {
  const [latest, setLatest] = useState<Latest | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    Promise.all([loadLatest('backup'), loadLatest('opruiming')])
      .then(([backup, opruiming]) => setLatest({ backup, opruiming }))
      .catch(() => setFailed(true));
  }, []);

  return (
    <section className={CARD_CLASS} aria-labelledby="systeem-titel">
      <h2 id="systeem-titel" className="font-serif text-xl text-primary">
        Back-up en bewaartermijnen
      </h2>
      {failed && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          De status kon niet worden geladen. Herlaad de pagina.
        </p>
      )}
      {latest && (
        <ul className="mt-2 divide-y divide-taupe/30">
          <Line label="Back-up van de database" row={latest.backup} />
          <Line
            label="Controle van de bewaartermijnen"
            row={latest.opruiming}
            detail={latest.opruiming ? cleanupDetail(latest.opruiming.details) : undefined}
          />
        </ul>
      )}
    </section>
  );
}
