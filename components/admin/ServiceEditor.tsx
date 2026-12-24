'use client';

import { useState } from 'react';
import ServiceForm, { type ServiceValues } from '@/components/admin/ServiceForm';
import { useToast } from '@/components/admin/Toast';
import { readLengthPricing } from '@/lib/admin/bookings';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, CARD_CLASS, FOCUS_RING } from '@/lib/admin/ui';
import type { ServiceRow } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';
import { LENGTH_OPTIONS } from '@/lib/treatments';

type ServiceEditorProps = {
  service: ServiceRow;
  groupNames: Record<string, string[]>;
  onChanged: () => void;
};

function summaryOf(service: ServiceRow): string {
  const pricing = readLengthPricing(service.length_pricing);
  if (!pricing) {
    const minutes = (service.active_duration_min ?? 0) + service.processing_duration_min;
    return `€${service.price_euro ?? '–'} · ${minutes} min`;
  }
  const prices = LENGTH_OPTIONS.map((length) => `€${pricing[length].price_euro}`).join(' / ');
  const minutes = LENGTH_OPTIONS.map(
    (length) => pricing[length].active_duration_min + (pricing[length].processing_duration_min ?? 0),
  ).join(' / ');
  return `${prices} · ${minutes} min`;
}

/** Eén behandeling in de lijst: aanpassen, tonen of verbergen en verwijderen. */
export default function ServiceEditor({ service, groupNames, onChanged }: ServiceEditorProps) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function save(values: ServiceValues): Promise<string | null> {
    const { error } = await supabase.from('services').update(values).eq('id', service.id);
    if (error) return 'Opslaan mislukt. Probeer opnieuw.';
    setOpen(false);
    toast(`${values.title} opgeslagen. Binnen een minuut op de website.`);
    onChanged();
    return null;
  }

  async function toggleVisible() {
    setBusy(true);
    const { error } = await supabase
      .from('services')
      .update({ is_active: !service.is_active })
      .eq('id', service.id);
    setBusy(false);
    if (error) {
      toast('Zichtbaarheid wijzigen mislukt. Probeer opnieuw.', { tone: 'error' });
      return;
    }
    toast(
      service.is_active
        ? `${service.title} staat niet meer op de website.`
        : `${service.title} staat weer op de website.`,
    );
    onChanged();
  }

  async function remove() {
    setBusy(true);
    const { error } = await supabase.from('services').delete().eq('id', service.id);
    setBusy(false);
    setConfirmDelete(false);
    if (error) {
      toast('Verwijderen mislukt. Probeer opnieuw.', { tone: 'error' });
      return;
    }
    toast(`${service.title} is verwijderd.`);
    onChanged();
  }

  return (
    <li className={`${CARD_CLASS} space-y-4 !py-3`}>
      <div className="flex items-start justify-between gap-3">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className={`min-h-12 min-w-0 flex-1 rounded-xl text-left ${FOCUS_RING}`}
        >
          <p className="font-medium text-primary">{service.title}</p>
          <p className="text-xs text-primary/70">{summaryOf(service)}</p>
          <p className="mt-1 text-xs font-medium text-accent-dark">{open ? 'Sluiten' : 'Aanpassen'}</p>
        </button>
        <button
          type="button"
          aria-pressed={service.is_active}
          aria-label={`${service.title} zichtbaar op de website`}
          disabled={busy}
          onClick={() => void toggleVisible()}
          className={`min-h-12 shrink-0 rounded-full px-4 text-sm font-medium disabled:opacity-50 ${
            service.is_active ? 'bg-accent-soft text-accent-dark' : 'bg-taupe/30 text-primary'
          } ${FOCUS_RING}`}
        >
          {service.is_active ? 'Zichtbaar' : 'Verborgen'}
        </button>
      </div>

      {open && (
        <>
          <ServiceForm
            service={service}
            groupNames={groupNames}
            submitLabel="Opslaan"
            onSave={save}
            onCancel={() => setOpen(false)}
          />
          {confirmDelete ? (
            <div className="rounded-2xl bg-red-50 p-4 text-sm text-red-800">
              <p>
                {service.title} definitief verwijderen? Bestaande afspraken blijven staan, maar klanten
                kunnen deze behandeling niet meer boeken. Tijdelijk verbergen kan ook.
              </p>
              <div className="mt-3 flex gap-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void remove()}
                  className={`${BUTTON_PRIMARY} !bg-red-700 hover:!bg-red-800`}
                >
                  Verwijderen
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className={BUTTON_SECONDARY}
                >
                  Behouden
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className={`min-h-12 text-sm font-medium text-red-700 underline-offset-4 hover:underline ${FOCUS_RING}`}
            >
              Behandeling verwijderen
            </button>
          )}
        </>
      )}
    </li>
  );
}
