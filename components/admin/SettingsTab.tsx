'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import GroupEditor from '@/components/admin/GroupEditor';
import RulesSection from '@/components/admin/RulesSection';
import ServiceEditor from '@/components/admin/ServiceEditor';
import ServiceForm, { type ServiceValues } from '@/components/admin/ServiceForm';
import { useToast } from '@/components/admin/Toast';
import { searchable } from '@/lib/admin/format';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, CARD_CLASS, FOCUS_RING, INPUT_CLASS } from '@/lib/admin/ui';
import type { ServiceGroupRow, ServiceRow, ServiceRuleRow } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';
import { TREATMENT_CATEGORIES } from '@/lib/treatments';

function slugify(title: string): string {
  return title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

type Group = { name: string; rows: ServiceRow[] };

/** Groepen in de volgorde waarin ze op de website staan: die van hun eerste behandeling. */
function groupsOf(rows: readonly ServiceRow[]): Group[] {
  const groups = new Map<string, ServiceRow[]>();
  for (const row of rows) {
    const name = row.group_name ?? '';
    groups.set(name, [...(groups.get(name) ?? []), row]);
  }
  return Array.from(groups, ([name, groupRows]) => ({ name, rows: groupRows }));
}

function swap<T>(list: readonly T[], index: number, direction: -1 | 1): T[] {
  const next = [...list];
  [next[index], next[index + direction]] = [next[index + direction], next[index]];
  return next;
}

export default function SettingsTab() {
  const toast = useToast();
  const [services, setServices] = useState<ServiceRow[] | null>(null);
  const [groups, setGroups] = useState<ServiceGroupRow[]>([]);
  const [rules, setRules] = useState<ServiceRuleRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [ordering, setOrdering] = useState(false);
  /** Groep waarvan de uitleg open staat: 'categorie/naam'. */
  const [openGroup, setOpenGroup] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      supabase.from('services').select('*').order('sort_order', { ascending: true }),
      supabase.from('service_groups').select('*'),
      supabase.from('service_rules').select('*').order('sort_order', { ascending: true }),
    ]).then(([serviceResult, groupResult, ruleResult]) => {
      if (cancelled) return;
      if (serviceResult.error || groupResult.error || ruleResult.error) {
        setError('Behandelingen laden mislukt. Herlaad de pagina.');
        return;
      }
      setError(null);
      setServices(serviceResult.data ?? []);
      setGroups(groupResult.data ?? []);
      setRules(ruleResult.data ?? []);
    });
    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  const reload = () => setReloadToken((token) => token + 1);

  const groupNames = useMemo(
    () =>
      Object.fromEntries(
        TREATMENT_CATEGORIES.map((category) => [
          category.id,
          groupsOf((services ?? []).filter((row) => row.category_id === category.id))
            .map((group) => group.name)
            .filter(Boolean),
        ]),
      ),
    [services],
  );

  const needle = searchable(query.trim());
  const matches = (services ?? []).filter((service) =>
    searchable(`${service.title} ${service.group_name ?? ''}`).includes(needle),
  );

  async function create(values: ServiceValues): Promise<string | null> {
    const id = slugify(values.title);
    if (!id) return 'De naam bevat geen letters of cijfers.';
    const { error: createError } = await supabase.from('services').insert({
      ...values,
      id,
      sort_order: Math.max(0, ...(services ?? []).map((service) => service.sort_order)) + 1,
    });
    if (createError) {
      return createError.code === '23505'
        ? 'Er bestaat al een behandeling met die naam.'
        : 'Behandeling toevoegen mislukt. Probeer opnieuw.';
    }
    setAdding(false);
    toast(`${values.title} toegevoegd. Binnen een minuut op de website.`);
    reload();
    return null;
  }

  /** Bewaart de nieuwe volgorde binnen één categorie. */
  async function reorder(categoryId: ServiceRow['category_id'], ordered: Group[]) {
    const ids = ordered.flatMap((group) => group.rows.map((row) => row.id));
    const position = new Map(ids.map((id, index) => [id, index + 1]));
    setServices((previous) =>
      (previous ?? [])
        .map((row) =>
          row.category_id === categoryId
            ? { ...row, sort_order: position.get(row.id) ?? row.sort_order }
            : row,
        )
        .sort((a, b) => a.sort_order - b.sort_order),
    );
    const { error: orderError } = await supabase.rpc('admin_reorder_services', { p_ids: ids });
    if (orderError) {
      toast('Volgorde bewaren mislukt. Probeer opnieuw.', { tone: 'error' });
      reload();
    }
  }

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <label className="block text-sm text-primary/80">
          Zoek een behandeling
          <input
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setOrdering(false);
            }}
            className={`mt-2 ${INPUT_CLASS}`}
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-expanded={adding}
            disabled={services === null}
            onClick={() => setAdding((value) => !value)}
            className={`${adding ? BUTTON_SECONDARY : BUTTON_PRIMARY} flex-1 whitespace-nowrap !px-4 sm:flex-none`}
          >
            {adding ? 'Sluiten' : 'Nieuwe behandeling'}
          </button>
          <button
            type="button"
            aria-pressed={ordering}
            disabled={services === null || needle !== ''}
            onClick={() => setOrdering((value) => !value)}
            className={`${ordering ? BUTTON_PRIMARY : BUTTON_SECONDARY} flex-1 whitespace-nowrap !px-4 sm:flex-none`}
          >
            {ordering ? 'Klaar' : 'Volgorde wijzigen'}
          </button>
        </div>
      </div>

      {adding && services !== null && (
        <section aria-labelledby="new-service" className={`${CARD_CLASS} space-y-4`}>
          <h2 id="new-service" className="font-serif text-xl font-normal text-primary">
            Nieuwe behandeling
          </h2>
          <ServiceForm
            service={null}
            groupNames={groupNames}
            submitLabel="Behandeling toevoegen"
            onSave={create}
            onCancel={() => setAdding(false)}
          />
        </section>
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
        const categoryGroups = groupsOf(
          matches.filter((service) => service.category_id === category.id),
        );
        if (categoryGroups.length === 0) return null;
        return (
          <section key={category.id} aria-labelledby={`cat-${category.id}`} className="space-y-5">
            <h2 id={`cat-${category.id}`} className="font-serif text-2xl font-normal text-primary">
              {category.title}
            </h2>
            {categoryGroups.map((group, groupIndex) => {
              const groupKey = `${category.id}/${group.name}`;
              const label = group.name || category.title;
              return (
                <div key={groupKey} className="space-y-2">
                  <div className="flex min-h-12 items-center justify-between gap-3">
                    <h3 className="font-medium text-primary">
                      {group.name || (categoryGroups.length > 1 ? 'Zonder groep' : 'Alle behandelingen')}
                    </h3>
                    {ordering ? (
                      categoryGroups.length > 1 && (
                        <MoveButtons
                          label={`groep ${label}`}
                          first={groupIndex === 0}
                          last={groupIndex === categoryGroups.length - 1}
                          onMove={(direction) =>
                            void reorder(category.id, swap(categoryGroups, groupIndex, direction))
                          }
                        />
                      )
                    ) : (
                      <button
                        type="button"
                        aria-expanded={openGroup === groupKey}
                        aria-label={`Uitleg en tips van ${label}`}
                        onClick={() => setOpenGroup(openGroup === groupKey ? null : groupKey)}
                        className={`min-h-12 rounded-xl px-2 text-sm text-accent-dark underline underline-offset-4 ${FOCUS_RING}`}
                      >
                        {openGroup === groupKey ? 'Sluiten' : 'Uitleg en tips'}
                      </button>
                    )}
                  </div>
                  {openGroup === groupKey && !ordering && (
                    <GroupEditor
                      categoryId={category.id}
                      name={group.name}
                      info={groups.find(
                        (row) => row.category_id === category.id && row.name === group.name,
                      )}
                      onSaved={() => {
                        setOpenGroup(null);
                        reload();
                      }}
                      onCancel={() => setOpenGroup(null)}
                    />
                  )}
                  <ul className="space-y-2">
                    {group.rows.map((service, index) =>
                      ordering ? (
                        <li
                          key={service.id}
                          className="flex min-h-14 items-center justify-between gap-3 rounded-2xl border border-taupe/40 bg-card pl-4 pr-1"
                        >
                          <span className="text-sm font-medium text-primary">{service.title}</span>
                          <MoveButtons
                            label={service.title}
                            first={index === 0}
                            last={index === group.rows.length - 1}
                            onMove={(direction) =>
                              void reorder(
                                category.id,
                                categoryGroups.map((other) =>
                                  other === group
                                    ? { ...group, rows: swap(group.rows, index, direction) }
                                    : other,
                                ),
                              )
                            }
                          />
                        </li>
                      ) : (
                        <ServiceEditor
                          key={service.id}
                          service={service}
                          groupNames={groupNames}
                          onChanged={reload}
                        />
                      ),
                    )}
                  </ul>
                </div>
              );
            })}
          </section>
        );
      })}

      {services !== null && !needle && !ordering && (
        <RulesSection rules={rules} services={services} onChanged={reload} />
      )}
    </div>
  );
}

type MoveButtonsProps = {
  label: string;
  first: boolean;
  last: boolean;
  onMove: (direction: -1 | 1) => void;
};

function MoveButtons({ label, first, last, onMove }: MoveButtonsProps) {
  const button = `inline-flex min-h-12 min-w-12 items-center justify-center rounded-full text-primary hover:bg-canvas disabled:opacity-30 ${FOCUS_RING}`;
  return (
    <span className="flex shrink-0">
      <button
        type="button"
        aria-label={`${label} hoger`}
        disabled={first}
        onClick={() => onMove(-1)}
        className={button}
      >
        <ArrowUp size={20} aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label={`${label} lager`}
        disabled={last}
        onClick={() => onMove(1)}
        className={button}
      >
        <ArrowDown size={20} aria-hidden="true" />
      </button>
    </span>
  );
}
