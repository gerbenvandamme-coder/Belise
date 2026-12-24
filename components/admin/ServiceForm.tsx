'use client';

import { useId, useState, type FormEvent } from 'react';
import Switch from '@/components/admin/Switch';
import { readLengthPricing } from '@/lib/admin/bookings';
import { useUnsavedGuard } from '@/lib/admin/nav';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, INPUT_CLASS } from '@/lib/admin/ui';
import type { ServiceRow } from '@/lib/database.types';
import {
  LENGTH_LABELS,
  LENGTH_OPTIONS,
  TREATMENT_CATEGORIES,
  type LengthOption,
  type TreatmentCategoryId,
} from '@/lib/treatments';

export type ServiceValues = Pick<
  ServiceRow,
  | 'title'
  | 'category_id'
  | 'group_name'
  | 'description'
  | 'price_euro'
  | 'active_duration_min'
  | 'processing_duration_min'
  | 'length_pricing'
>;

type Fields = { price: string; active: string; processing: string };
type FieldKey = 'fixed' | LengthOption;

const EMPTY_FIELDS: Fields = { price: '', active: '', processing: '0' };

/** Dit bedrag staat ook uitgeschreven in de voorwaarden en de veelgestelde vragen. */
const SUPPLEMENT_ID = 'supplement-andere-salon';

/** Geheel getal, of null als het ongeldig is. min = kleinste toegelaten waarde. */
function parseWhole(raw: string, min: number): number | null {
  const value = Number(raw);
  return raw.trim() && Number.isInteger(value) && value >= min ? value : null;
}

function initialFields(service: ServiceRow | null): Record<FieldKey, Fields> {
  const pricing = service ? readLengthPricing(service.length_pricing) : null;
  const fixed: Fields =
    service && !pricing
      ? {
          price: String(service.price_euro ?? ''),
          active: String(service.active_duration_min ?? ''),
          processing: String(service.processing_duration_min),
        }
      : EMPTY_FIELDS;
  const perLength = (length: LengthOption): Fields =>
    pricing
      ? {
          price: String(pricing[length].price_euro),
          active: String(pricing[length].active_duration_min),
          processing: String(pricing[length].processing_duration_min ?? 0),
        }
      : EMPTY_FIELDS;
  return {
    fixed,
    short: perLength('short'),
    medium: perLength('medium'),
    long: perLength('long'),
  };
}

type ServiceFormProps = {
  /** Null bij een nieuwe behandeling. */
  service: ServiceRow | null;
  /** Bestaande groepen per categorie, als suggestie. */
  groupNames: Record<string, string[]>;
  submitLabel: string;
  /** Geeft een foutmelding terug, of null als het gelukt is. */
  onSave: (values: ServiceValues) => Promise<string | null>;
  onCancel: () => void;
};

/** Alles van één behandeling. Zelfde formulier voor nieuw en aanpassen. */
export default function ServiceForm({
  service,
  groupNames,
  submitLabel,
  onSave,
  onCancel,
}: ServiceFormProps) {
  const listId = useId();
  const [title, setTitle] = useState(service?.title ?? '');
  const [categoryId, setCategoryId] = useState<TreatmentCategoryId>(service?.category_id ?? 'nails');
  const [group, setGroup] = useState(service?.group_name ?? '');
  const [description, setDescription] = useState(service?.description ?? '');
  const [perLength, setPerLength] = useState(Boolean(service?.length_pricing));
  const [fields, setFields] = useState(() => initialFields(service));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useUnsavedGuard(dirty);

  const keys: FieldKey[] = perLength ? [...LENGTH_OPTIONS] : ['fixed'];

  function setField(key: FieldKey, name: keyof Fields, value: string) {
    setFields((previous) => ({ ...previous, [key]: { ...previous[key], [name]: value } }));
  }

  function togglePerLength() {
    setDirty(true);
    // Neem over wat er al stond, zodat ze niet van nul moet beginnen.
    setFields((previous) => {
      if (perLength) return { ...previous, fixed: previous.fixed.price ? previous.fixed : previous.short };
      if (previous.short.price) return previous;
      return { ...previous, short: previous.fixed, medium: previous.fixed, long: previous.fixed };
    });
    setPerLength(!perLength);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim()) {
      setError('Geef de behandeling een naam.');
      return;
    }
    const parsed = keys.map((key) => ({
      key,
      price: parseWhole(fields[key].price, 0),
      active: parseWhole(fields[key].active, 1),
      processing: parseWhole(fields[key].processing, 0),
    }));
    if (parsed.some((row) => row.price === null || row.active === null || row.processing === null)) {
      setError(
        'Vul overal hele getallen in, zonder komma. Prijs en inwerktijd mogen 0 zijn, de duur is minstens 1 minuut.',
      );
      return;
    }

    setError(null);
    setSaving(true);
    const problem = await onSave({
      title: title.trim(),
      category_id: categoryId,
      group_name: group.trim() || null,
      description: description.trim(),
      price_euro: perLength ? null : parsed[0].price,
      active_duration_min: perLength ? null : parsed[0].active,
      processing_duration_min: perLength ? 0 : (parsed[0].processing ?? 0),
      length_pricing: perLength
        ? Object.fromEntries(
            parsed.map((row) => [
              row.key,
              {
                price_euro: row.price,
                active_duration_min: row.active,
                processing_duration_min: row.processing,
              },
            ]),
          )
        : null,
    });
    setSaving(false);
    setError(problem);
    if (!problem) setDirty(false);
  }

  return (
    <form onSubmit={submit} onChange={() => setDirty(true)} noValidate className="space-y-4">
      <label className="block text-sm text-primary/80">
        Naam
        <input
          type="text"
          maxLength={80}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className={`mt-2 ${INPUT_CLASS}`}
        />
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm text-primary/80">
          Categorie
          <select
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value as TreatmentCategoryId)}
            className={`mt-2 ${INPUT_CLASS}`}
          >
            {TREATMENT_CATEGORIES.map((category) => (
              <option key={category.id} value={category.id}>
                {category.title}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm text-primary/80">
          Groep (optioneel, bv. Gelnagels)
          <input
            type="text"
            maxLength={60}
            list={listId}
            autoComplete="off"
            value={group}
            onChange={(event) => setGroup(event.target.value)}
            className={`mt-2 ${INPUT_CLASS}`}
          />
          <datalist id={listId}>
            {(groupNames[categoryId] ?? []).map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </label>
      </div>

      <label className="block text-sm text-primary/80">
        Korte uitleg voor de klant (optioneel)
        <textarea
          rows={2}
          maxLength={300}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          className={`mt-2 ${INPUT_CLASS}`}
        />
      </label>

      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-primary/80">Prijs en duur per haarlengte</p>
        <Switch
          checked={perLength}
          label="Prijs en duur per haarlengte"
          onChange={togglePerLength}
        />
      </div>

      {keys.map((key) => (
        <fieldset key={key} className="space-y-2">
          {key !== 'fixed' && (
            <legend className="text-sm font-medium text-primary">{LENGTH_LABELS[key]}</legend>
          )}
          <div className="grid grid-cols-3 items-end gap-3">
            {(
              [
                ['price', 'Prijs (€)', 0],
                ['active', 'Duur (min)', 1],
                ['processing', 'Inwerktijd (min)', 0],
              ] as const
            ).map(([name, label, min]) => (
              <label key={name} className="text-sm text-primary/80">
                {label}
                <input
                  type="number"
                  inputMode="numeric"
                  min={min}
                  step={1}
                  value={fields[key][name]}
                  onChange={(event) => setField(key, name, event.target.value)}
                  className={`mt-2 ${INPUT_CLASS}`}
                />
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <p className="text-xs text-primary/70">
        De agenda plant met duur en inwerktijd samen. Inwerktijd is wachttijd zonder actief werk, zoals
        bij een kleuring.
      </p>
      {service?.id === SUPPLEMENT_ID && (
        <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Dit bedrag staat ook in de voorwaarden en de veelgestelde vragen. Verander je de prijs, laat
          die teksten dan mee aanpassen.
        </p>
      )}

      {error && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <button type="submit" disabled={saving} className={BUTTON_PRIMARY}>
          {saving ? 'Opslaan…' : submitLabel}
        </button>
        <button type="button" disabled={saving} onClick={onCancel} className={BUTTON_SECONDARY}>
          Annuleren
        </button>
      </div>
    </form>
  );
}
