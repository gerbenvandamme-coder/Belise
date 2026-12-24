'use client';

import { useState, type FormEvent } from 'react';
import { useToast } from '@/components/admin/Toast';
import { useUnsavedGuard } from '@/lib/admin/nav';
import {
  BUTTON_PRIMARY,
  BUTTON_SECONDARY,
  CARD_CLASS,
  FOCUS_RING,
  INPUT_CLASS,
} from '@/lib/admin/ui';
import type { ServiceRow, ServiceRuleRow } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';
import { TREATMENT_CATEGORIES } from '@/lib/treatments';

type RulesSectionProps = {
  rules: readonly ServiceRuleRow[];
  services: readonly ServiceRow[];
  onChanged: () => void;
};

/** Welke behandelingen niet samen in één afspraak kunnen. */
export default function RulesSection({ rules, services, onChanged }: RulesSectionProps) {
  const toast = useToast();
  /** Id van de regel die open staat, of 'new'. */
  const [editing, setEditing] = useState<string | null>(null);

  async function save(rule: ServiceRuleRow | null, reason: string, ids: string[]): Promise<boolean> {
    const values = { reason, service_ids: ids };
    const { error } = rule
      ? await supabase.from('service_rules').update(values).eq('id', rule.id)
      : await supabase
          .from('service_rules')
          .insert({ ...values, sort_order: Math.max(0, ...rules.map((row) => row.sort_order)) + 1 });
    if (error) return false;
    toast('Combinatieregel opgeslagen.');
    setEditing(null);
    onChanged();
    return true;
  }

  async function remove(rule: ServiceRuleRow) {
    const { error } = await supabase.from('service_rules').delete().eq('id', rule.id);
    if (error) {
      toast('Verwijderen mislukt. Probeer opnieuw.', { tone: 'error' });
      return;
    }
    toast('Regel verwijderd. Klanten kunnen deze behandelingen nu samen boeken.', {
      action: {
        label: 'Ongedaan maken',
        run: () =>
          void supabase
            .from('service_rules')
            .insert(rule)
            .then(({ error: undoError }) => {
              if (undoError) toast('Ongedaan maken mislukt.', { tone: 'error' });
              onChanged();
            }),
      },
    });
    setEditing(null);
    onChanged();
  }

  return (
    <section aria-labelledby="rules-heading" className="space-y-3">
      <h2 id="rules-heading" className="font-serif text-xl font-normal text-primary">
        Niet samen te boeken
      </h2>
      <p className="text-sm text-primary/75">
        Uit elke regel kan een klant één behandeling kiezen. Kiest die een tweede, dan vervangt ze de
        eerste en ziet de klant de reden. Zelf inplannen in de agenda kan altijd.
      </p>
      <ul className="space-y-2">
        {rules.map((rule) => {
          const titles = services
            .filter((service) => rule.service_ids.includes(service.id))
            .map((service) => service.title);
          return (
            <li key={rule.id} className={`${CARD_CLASS} space-y-4 !py-3`}>
              <button
                type="button"
                aria-expanded={editing === rule.id}
                onClick={() => setEditing(editing === rule.id ? null : rule.id)}
                className={`min-h-12 w-full rounded-xl text-left ${FOCUS_RING}`}
              >
                <p className="font-medium text-primary">{titles.join(' · ') || 'Geen behandelingen meer'}</p>
                <p className="mt-0.5 text-sm text-primary/75">{rule.reason}</p>
                <p className="mt-1 text-xs font-medium text-accent-dark">
                  {editing === rule.id ? 'Sluiten' : 'Aanpassen'}
                </p>
              </button>
              {editing === rule.id && (
                <RuleForm
                  rule={rule}
                  services={services}
                  onSave={(reason, ids) => save(rule, reason, ids)}
                  onCancel={() => setEditing(null)}
                  onRemove={() => void remove(rule)}
                />
              )}
            </li>
          );
        })}
      </ul>
      {editing === 'new' ? (
        <div className={CARD_CLASS}>
          <RuleForm
            rule={null}
            services={services}
            onSave={(reason, ids) => save(null, reason, ids)}
            onCancel={() => setEditing(null)}
          />
        </div>
      ) : (
        <button type="button" onClick={() => setEditing('new')} className={BUTTON_SECONDARY}>
          Nieuwe combinatieregel
        </button>
      )}
    </section>
  );
}

type RuleFormProps = {
  rule: ServiceRuleRow | null;
  services: readonly ServiceRow[];
  onSave: (reason: string, ids: string[]) => Promise<boolean>;
  onCancel: () => void;
  onRemove?: () => void;
};

function RuleForm({ rule, services, onSave, onCancel, onRemove }: RuleFormProps) {
  const [reason, setReason] = useState(rule?.reason ?? '');
  // Verwijderde behandelingen vallen hier vanzelf weg.
  const [ids, setIds] = useState<string[]>(() =>
    (rule?.service_ids ?? []).filter((id) => services.some((service) => service.id === id)),
  );
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useUnsavedGuard(dirty);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ids.length < 2) {
      setError('Kies minstens twee behandelingen.');
      return;
    }
    if (!reason.trim()) {
      setError('Schrijf kort waarom ze niet samen kunnen. De klant krijgt dit te zien.');
      return;
    }
    setError(null);
    setSaving(true);
    const saved = await onSave(reason.trim(), ids);
    if (!saved) {
      setSaving(false);
      setError('Opslaan mislukt. Probeer opnieuw.');
    }
  }

  return (
    <form onSubmit={submit} onChange={() => setDirty(true)} className="space-y-4">
      {TREATMENT_CATEGORIES.map((category) => {
        const rows = services.filter((service) => service.category_id === category.id);
        if (rows.length === 0) return null;
        return (
          <fieldset key={category.id}>
            <legend className="text-sm font-medium text-primary">{category.title}</legend>
            <div className="mt-1 grid sm:grid-cols-2 sm:gap-x-4">
              {rows.map((service) => (
                <label
                  key={service.id}
                  className="flex min-h-12 items-center gap-3 text-sm text-primary/85"
                >
                  <input
                    type="checkbox"
                    checked={ids.includes(service.id)}
                    onChange={(event) =>
                      setIds((previous) =>
                        event.target.checked
                          ? [...previous, service.id]
                          : previous.filter((id) => id !== service.id),
                      )
                    }
                    className="h-5 w-5 shrink-0 accent-accent"
                  />
                  {service.title}
                </label>
              ))}
            </div>
          </fieldset>
        );
      })}
      <label className="block text-sm text-primary/80">
        Reden voor de klant
        <input
          type="text"
          maxLength={200}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder='Bv. "Benen volledig" bevat de onderbenen al.'
          className={`mt-2 ${INPUT_CLASS}`}
        />
      </label>
      {error && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <button type="submit" disabled={saving} className={BUTTON_PRIMARY}>
          {saving ? 'Opslaan…' : 'Regel opslaan'}
        </button>
        <button type="button" disabled={saving} onClick={onCancel} className={BUTTON_SECONDARY}>
          Annuleren
        </button>
      </div>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          className={`min-h-12 text-sm font-medium text-red-700 underline-offset-4 hover:underline ${FOCUS_RING}`}
        >
          Regel verwijderen
        </button>
      )}
    </form>
  );
}
