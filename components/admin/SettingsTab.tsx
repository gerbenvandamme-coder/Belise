'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useToast } from '@/components/admin/Toast';
import { searchable } from '@/lib/admin/format';
import { supabase } from '@/lib/supabase';
import {
  BUTTON_PRIMARY,
  BUTTON_SECONDARY,
  CARD_CLASS,
  FOCUS_RING,
  INPUT_CLASS,
} from '@/lib/admin/ui';
import {
  LENGTH_LABELS,
  LENGTH_OPTIONS,
  TREATMENT_CATEGORIES,
  type LengthOption,
  type TreatmentCategoryId,
} from '@/lib/treatments';
import type { ServiceRow } from '@/lib/database.types';

type LengthPricing = Record<
  LengthOption,
  { price_euro: number; active_duration_min: number; processing_duration_min: number }
>;

const FIXED_KEY = 'fixed';

function readLengthPricing(value: ServiceRow['length_pricing']): LengthPricing | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as unknown as LengthPricing;
}

function slugify(title: string): string {
  return title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export default function SettingsTab() {
  const [services, setServices] = useState<ServiceRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    let cancelled = false;

    supabase
      .from('services')
      .select('*')
      .order('category_id', { ascending: true })
      .order('sort_order', { ascending: true })
      .then(({ data, error: loadError }) => {
        if (cancelled) return;
        if (loadError) {
          setError('Behandelingen laden mislukt.');
          return;
        }
        setError(null);
        setServices(data ?? []);
      });

    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  const reload = () => setReloadToken((token) => token + 1);
  const nextSortOrder =
    Math.max(0, ...(services ?? []).map((service) => service.sort_order)) + 1;

  const needle = searchable(query.trim());
  const matches = (services ?? []).filter((service) =>
    searchable(`${service.title} ${service.group_name ?? ''}`).includes(needle),
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="block flex-1 text-sm text-primary/80">
          Zoek een behandeling
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className={`mt-2 ${INPUT_CLASS}`}
          />
        </label>
        <button
          type="button"
          aria-expanded={adding}
          disabled={services === null}
          onClick={() => setAdding((value) => !value)}
          className={adding ? BUTTON_SECONDARY : BUTTON_PRIMARY}
        >
          {adding ? 'Sluiten' : 'Nieuwe behandeling'}
        </button>
      </div>

      {adding && services !== null && (
        <NewServiceForm
          nextSortOrder={nextSortOrder}
          onCreated={() => {
            setAdding(false);
            reload();
          }}
        />
      )}

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {services === null && !error && (
        <p role="status" className="text-sm text-primary/70">
          Behandelingen laden…
        </p>
      )}
      {services !== null && matches.length === 0 && (
        <p className="text-sm text-primary/80">
          {needle ? `Geen behandeling gevonden voor "${query.trim()}".` : 'Nog geen behandelingen.'}
        </p>
      )}

      {TREATMENT_CATEGORIES.map((category) => {
        const rows = matches.filter((service) => service.category_id === category.id);
        if (rows.length === 0) return null;
        return (
          <section key={category.id} aria-labelledby={`cat-${category.id}`} className="space-y-3">
            <h2 id={`cat-${category.id}`} className="font-serif text-xl font-normal text-primary">
              {category.title}
            </h2>
            <ul className="space-y-2">
              {rows.map((service) => (
                <ServiceEditor key={service.id} service={service} onChanged={reload} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

type ServiceEditorProps = {
  service: ServiceRow;
  onChanged: () => void;
};

type Fields = { price: string; active: string; processing: string };

function toFields(price: number | null | undefined, active: number | null | undefined, processing: number | null | undefined): Fields {
  return { price: String(price ?? ''), active: String(active ?? ''), processing: String(processing ?? 0) };
}

/** Geheel getal, of null als het ongeldig is. min = kleinste toegelaten waarde. */
function parseWhole(raw: string, min: number): number | null {
  const value = Number(raw);
  return raw.trim() && Number.isInteger(value) && value >= min ? value : null;
}

/**
 * Eén behandeling: naam, groep, prijs en duur aanpassen, zichtbaarheid en verwijderen.
 * Duurtijden zijn richttijden; de agenda plant ermee.
 */
function ServiceEditor({ service, onChanged }: ServiceEditorProps) {
  const toast = useToast();
  const [formError, setFormError] = useState<string | null>(null);
  const pricing = readLengthPricing(service.length_pricing);
  const initialFields = (): Record<string, Fields> =>
    pricing
      ? Object.fromEntries(
          LENGTH_OPTIONS.map((length) => [
            length,
            toFields(
              pricing[length].price_euro,
              pricing[length].active_duration_min,
              pricing[length].processing_duration_min,
            ),
          ]),
        )
      : {
          [FIXED_KEY]: toFields(
            service.price_euro,
            service.active_duration_min,
            service.processing_duration_min,
          ),
        };

  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(service.title);
  const [group, setGroup] = useState(service.group_name ?? '');
  const [fields, setFields] = useState<Record<string, Fields>>(initialFields);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const summary = pricing
    ? LENGTH_OPTIONS.map((length) => `€${pricing[length].price_euro}`).join(' / ')
    : `€${service.price_euro ?? '–'}`;
  const durationSummary = pricing
    ? LENGTH_OPTIONS.map((length) => pricing[length].active_duration_min).join(' / ') + ' min'
    : `${service.active_duration_min ?? '–'} min`;

  function setField(key: string, name: keyof Fields, value: string) {
    setFields((previous) => ({ ...previous, [key]: { ...previous[key], [name]: value } }));
  }

  async function save() {
    setFormError(null);
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setFormError('Geef de behandeling een naam.');
      return;
    }

    const parsed: Record<string, { price: number; active: number; processing: number }> = {};
    for (const [key, value] of Object.entries(fields)) {
      const price = parseWhole(value.price, 0);
      const active = parseWhole(value.active, 1);
      const processing = parseWhole(value.processing, 0);
      if (price === null || active === null || processing === null) {
        setFormError(`Vul overal hele getallen in, zonder komma. Prijs en inwerktijd mogen 0 zijn, de duur is minstens 1 minuut.`);
        return;
      }
      parsed[key] = { price, active, processing };
    }

    const update: Partial<ServiceRow> = { title: cleanTitle, group_name: group.trim() || null };
    if (pricing) {
      update.length_pricing = Object.fromEntries(
        LENGTH_OPTIONS.map((length) => [
          length,
          {
            price_euro: parsed[length].price,
            active_duration_min: parsed[length].active,
            processing_duration_min: parsed[length].processing,
          },
        ]),
      );
    } else {
      update.price_euro = parsed[FIXED_KEY].price;
      update.active_duration_min = parsed[FIXED_KEY].active;
      update.processing_duration_min = parsed[FIXED_KEY].processing;
    }

    setSaving(true);
    const { error } = await supabase.from('services').update(update).eq('id', service.id);
    setSaving(false);

    if (error) {
      setFormError('Opslaan mislukt. Probeer opnieuw.');
      return;
    }
    setOpen(false);
    toast(`${cleanTitle} opgeslagen. Binnen een minuut op de website.`);
    onChanged();
  }

  async function toggleVisible() {
    setSaving(true);
    const { error } = await supabase
      .from('services')
      .update({ is_active: !service.is_active })
      .eq('id', service.id);
    setSaving(false);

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
    setSaving(true);
    const { error } = await supabase.from('services').delete().eq('id', service.id);
    setSaving(false);
    setConfirmDelete(false);

    if (error) {
      toast('Verwijderen mislukt. Probeer opnieuw.', { tone: 'error' });
      return;
    }
    toast(`${service.title} is verwijderd.`);
    onChanged();
  }

  function cancel() {
    setFormError(null);
    setTitle(service.title);
    setGroup(service.group_name ?? '');
    setFields(initialFields());
    setOpen(false);
  }

  return (
    <li className={`${CARD_CLASS} space-y-4 !py-3`}>
      <div className="flex items-start justify-between gap-3">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className={`min-h-12 flex-1 rounded-xl text-left ${FOCUS_RING}`}
        >
          <p className="font-medium text-primary">{service.title}</p>
          <p className="text-xs text-primary/70">
            {service.group_name ? `${service.group_name} · ` : ''}
            {summary} · {durationSummary}
          </p>
          <p className="mt-1 text-xs font-medium text-accent-dark">{open ? 'Sluiten' : 'Aanpassen'}</p>
        </button>
        <button
          type="button"
          aria-pressed={service.is_active}
          disabled={saving}
          onClick={toggleVisible}
          className={`min-h-12 shrink-0 rounded-full px-4 text-sm font-medium disabled:opacity-50 ${
            service.is_active ? 'bg-accent-soft text-accent-dark' : 'bg-taupe/30 text-primary'
          } ${FOCUS_RING}`}
        >
          {service.is_active ? 'Zichtbaar' : 'Verborgen'}
        </button>
      </div>

      {open && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm text-primary/80">
              Naam
              <input
                type="text"
                maxLength={80}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                className={`mt-2 ${INPUT_CLASS}`}
              />
            </label>
            <label className="text-sm text-primary/80">
              Groep (optioneel)
              <input
                type="text"
                maxLength={60}
                value={group}
                onChange={(event) => setGroup(event.target.value)}
                className={`mt-2 ${INPUT_CLASS}`}
              />
            </label>
          </div>

          {Object.keys(fields).map((key) => (
            <fieldset key={key} className="space-y-2">
              {key !== FIXED_KEY && (
                <legend className="text-xs font-semibold uppercase tracking-[0.12em] text-primary/70">
                  {LENGTH_LABELS[key as LengthOption]}
                </legend>
              )}
              <div className="grid grid-cols-3 items-end gap-3">
                <label className="text-sm text-primary/80">
                  Prijs (€)
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={1}
                    value={fields[key].price}
                    onChange={(event) => setField(key, 'price', event.target.value)}
                    className={`mt-2 ${INPUT_CLASS}`}
                  />
                </label>
                <label className="text-sm text-primary/80">
                  Duur (min)
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    step={1}
                    value={fields[key].active}
                    onChange={(event) => setField(key, 'active', event.target.value)}
                    className={`mt-2 ${INPUT_CLASS}`}
                  />
                </label>
                <label className="text-sm text-primary/80">
                  Inwerktijd (min)
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={1}
                    value={fields[key].processing}
                    onChange={(event) => setField(key, 'processing', event.target.value)}
                    className={`mt-2 ${INPUT_CLASS}`}
                  />
                </label>
              </div>
            </fieldset>
          ))}
          <p className="text-xs text-primary/70">
            De duur is een richttijd: de agenda plant er afspraken mee. Inwerktijd is wachttijd
            zonder actief werk (bv. bij kleuring).
          </p>

          {formError && (
            <p role="alert" className="text-sm font-medium text-red-700">
              {formError}
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <button type="button" disabled={saving} onClick={save} className={`${BUTTON_PRIMARY} w-full`}>
              {saving ? 'Opslaan…' : 'Opslaan'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={cancel}
              className={`min-h-12 w-full rounded-full border border-primary/20 text-sm font-medium text-primary ${FOCUS_RING}`}
            >
              Annuleren
            </button>
          </div>

          {confirmDelete ? (
            <div className="rounded-2xl bg-red-50 p-4 text-sm text-red-800">
              <p>
                {service.title} definitief verwijderen? Bestaande afspraken blijven staan, maar
                klanten kunnen deze behandeling niet meer boeken. Tijdelijk verbergen kan ook.
              </p>
              <div className="mt-3 flex gap-3">
                <button
                  type="button"
                  disabled={saving}
                  onClick={remove}
                  className={`min-h-12 rounded-full bg-red-700 px-5 font-medium text-white ${FOCUS_RING}`}
                >
                  Verwijderen
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className={`min-h-12 rounded-full px-5 font-medium text-red-800 ${FOCUS_RING}`}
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
        </div>
      )}
    </li>
  );
}

type NewServiceFormProps = {
  nextSortOrder: number;
  onCreated: () => void;
};

function NewServiceForm({ nextSortOrder, onCreated }: NewServiceFormProps) {
  const toast = useToast();
  const [formError, setFormError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState<TreatmentCategoryId>('nails');
  const [price, setPrice] = useState('');
  const [duration, setDuration] = useState('');
  const [processing, setProcessing] = useState('0');
  const [group, setGroup] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanTitle = title.trim();
    const priceValue = parseWhole(price, 0);
    const durationValue = parseWhole(duration, 1);
    const processingValue = parseWhole(processing, 0);

    if (!cleanTitle) {
      setFormError('Geef de behandeling een naam.');
      return;
    }
    if (priceValue === null || durationValue === null || processingValue === null) {
      setFormError('Vul hele getallen in, zonder komma. De duur is minstens 1 minuut.');
      return;
    }
    const id = slugify(cleanTitle);
    if (!id) {
      setFormError('De naam bevat geen letters of cijfers.');
      return;
    }

    setSaving(true);
    const { error } = await supabase.from('services').insert({
      id,
      category_id: categoryId,
      title: cleanTitle,
      group_name: group.trim() || null,
      price_euro: priceValue,
      active_duration_min: durationValue,
      processing_duration_min: processingValue,
      sort_order: nextSortOrder,
    });
    setSaving(false);

    if (error) {
      setFormError(
        error.code === '23505'
          ? 'Er bestaat al een behandeling met die naam.'
          : 'Behandeling toevoegen mislukt.',
      );
      return;
    }

    toast(`${cleanTitle} toegevoegd. Binnen een minuut op de website.`);
    onCreated();
  }

  return (
    <form onSubmit={handleSubmit} className={`${CARD_CLASS} space-y-4`}>
      <h3 className="font-serif text-xl font-normal text-primary">Nieuwe behandeling</h3>

      <label className="block text-sm text-primary/80">
        Naam
        <input
          type="text"
          required
          maxLength={80}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className={`mt-2 ${INPUT_CLASS}`}
        />
      </label>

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
          value={group}
          onChange={(event) => setGroup(event.target.value)}
          className={`mt-2 ${INPUT_CLASS}`}
        />
      </label>

      <div className="grid grid-cols-3 items-end gap-3">
        <label className="text-sm text-primary/80">
          Prijs (€)
          <input
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            required
            value={price}
            onChange={(event) => setPrice(event.target.value)}
            className={`mt-2 ${INPUT_CLASS}`}
          />
        </label>
        <label className="text-sm text-primary/80">
          Duur (min)
          <input
            type="number"
            inputMode="numeric"
            min={1}
            step={1}
            required
            value={duration}
            onChange={(event) => setDuration(event.target.value)}
            className={`mt-2 ${INPUT_CLASS}`}
          />
        </label>
        <label className="text-sm text-primary/80">
          Inwerktijd (min)
          <input
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            value={processing}
            onChange={(event) => setProcessing(event.target.value)}
            className={`mt-2 ${INPUT_CLASS}`}
          />
        </label>
      </div>

      {formError && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {formError}
        </p>
      )}
      <button type="submit" disabled={saving} className={`${BUTTON_PRIMARY} w-full`}>
        {saving ? 'Toevoegen…' : 'Behandeling toevoegen'}
      </button>
    </form>
  );
}
