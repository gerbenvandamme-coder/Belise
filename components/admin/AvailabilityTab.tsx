'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Trash2 } from 'lucide-react';
import BookingWindowSettings from '@/components/admin/BookingWindowSettings';
import Switch from '@/components/admin/Switch';
import { useToast } from '@/components/admin/Toast';
import BlocksSection from '@/components/admin/BlocksSection';
import { adminHref } from '@/lib/admin/nav';
import { supabase } from '@/lib/supabase';
import { toDateKey } from '@/lib/schedule';
import { addDays, formatDate, formatTime } from '@/lib/admin/format';
import {
  BUTTON_PRIMARY,
  BUTTON_SECONDARY,
  CARD_CLASS,
  FOCUS_RING,
  INPUT_CLASS,
  SECTION_LABEL,
} from '@/lib/admin/ui';
import type { DateOverrideRow } from '@/lib/database.types';

// Maandag eerst. Waarden volgen Date.getDay(): 0 = zondag.
const WEEK_ORDER: { dayOfWeek: number; name: string }[] = [
  { dayOfWeek: 1, name: 'Maandag' },
  { dayOfWeek: 2, name: 'Dinsdag' },
  { dayOfWeek: 3, name: 'Woensdag' },
  { dayOfWeek: 4, name: 'Donderdag' },
  { dayOfWeek: 5, name: 'Vrijdag' },
  { dayOfWeek: 6, name: 'Zaterdag' },
  { dayOfWeek: 0, name: 'Zondag' },
];

// Zelfde standaardwaarden als de tabel weekly_availability.
const DEFAULT_START = '09:00';
const DEFAULT_END = '18:00';

type WeeklyDay = {
  day_of_week: number;
  start_time: string;
  end_time: string;
  is_active: boolean;
};

type OverrideForm = {
  date: string;
  /** Laatste dag van de periode. Leeg = enkel de eerste dag. */
  until: string;
  open: boolean;
  start: string;
  end: string;
  note: string;
};

function defaultDay(dayOfWeek: number): WeeklyDay {
  return {
    day_of_week: dayOfWeek,
    start_time: DEFAULT_START,
    end_time: DEFAULT_END,
    is_active: false,
  };
}

function isValidWindow(start: string, end: string): boolean {
  return Boolean(start && end) && start.slice(0, 5) < end.slice(0, 5);
}

/** Langste periode die in één keer ingegeven kan worden. */
const MAX_PERIOD_DAYS = 92;

function datesBetween(from: string, until: string): string[] {
  const dates: string[] = [];
  for (let date = from; date <= until && dates.length <= MAX_PERIOD_DAYS; date = addDays(date, 1)) {
    dates.push(date);
  }
  return dates;
}

type Period = { from: string; until: string; rows: DateOverrideRow[] };

/** Voegt opeenvolgende dagen met dezelfde instelling samen, zodat een week verlof één regel is. */
function groupPeriods(rows: readonly DateOverrideRow[]): Period[] {
  const periods: Period[] = [];
  for (const row of rows) {
    const last = periods[periods.length - 1];
    const same =
      last &&
      addDays(last.until, 1) === row.specific_date &&
      last.rows[0].is_available === row.is_available &&
      last.rows[0].start_time === row.start_time &&
      last.rows[0].end_time === row.end_time &&
      last.rows[0].note === row.note;
    if (same) {
      last.until = row.specific_date;
      last.rows.push(row);
    } else {
      periods.push({ from: row.specific_date, until: row.specific_date, rows: [row] });
    }
  }
  return periods;
}

function periodLabel(from: string, until: string): string {
  return from === until ? formatDate(from) : `${formatDate(from)} t.e.m. ${formatDate(until)}`;
}

function countLabel(count: number): string {
  return count === 1 ? '1 afspraak' : `${count} afspraken`;
}

function dayName(dayOfWeek: number): string {
  return WEEK_ORDER.find((day) => day.dayOfWeek === dayOfWeek)?.name ?? 'Onbekende dag';
}

export default function AvailabilityTab() {
  const toast = useToast();
  // saved = wat in de database staat; weekly = wat op het scherm staat.
  const [saved, setSaved] = useState<Record<number, WeeklyDay> | null>(null);
  const [weekly, setWeekly] = useState<Record<number, WeeklyDay>>({});
  const [overrides, setOverrides] = useState<DateOverrideRow[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Aantal afspraken in de periode die gesloten wordt; vraagt eerst een bevestiging. */
  const [conflicts, setConflicts] = useState<number | null>(null);
  const [form, setForm] = useState<OverrideForm>(() => ({
    date: toDateKey(new Date()),
    until: '',
    open: false,
    start: '09:00',
    end: '16:00',
    note: '',
  }));

  const loadAll = useCallback(async () => {
    const today = toDateKey(new Date());
    const [weeklyResult, overrideResult] = await Promise.all([
      supabase.from('weekly_availability').select('*'),
      supabase
        .from('date_overrides')
        .select('*')
        .gte('specific_date', today)
        .order('specific_date', { ascending: true }),
    ]);

    if (weeklyResult.error || overrideResult.error) {
      setLoadError(true);
      return;
    }

    const byDay: Record<number, WeeklyDay> = {};
    for (const row of weeklyResult.data ?? []) {
      byDay[row.day_of_week] = row;
    }
    setLoadError(false);
    setSaved(byDay);
    setWeekly(byDay);
    setOverrides(overrideResult.data ?? []);
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function saveDay(day: WeeklyDay) {
    const before = saved?.[day.day_of_week] ?? defaultDay(day.day_of_week);
    const unchanged =
      before.is_active === day.is_active &&
      before.start_time.slice(0, 5) === day.start_time.slice(0, 5) &&
      before.end_time.slice(0, 5) === day.end_time.slice(0, 5);
    if (unchanged) return;

    const name = dayName(day.day_of_week);
    if (!isValidWindow(day.start_time, day.end_time)) {
      toast(`${name} niet opgeslagen: het beginuur moet vóór het einduur liggen.`, { tone: 'error' });
      return;
    }

    const { error } = await supabase
      .from('weekly_availability')
      .upsert(day, { onConflict: 'day_of_week' });

    if (error) {
      // Zet het scherm terug op wat echt opgeslagen is.
      setWeekly((previous) => ({ ...previous, [day.day_of_week]: before }));
      toast(`${name} opslaan mislukt. Probeer opnieuw.`, { tone: 'error' });
      return;
    }
    setSaved((previous) => ({ ...previous, [day.day_of_week]: day }));

    if (day.is_active) {
      toast(`${name} opgeslagen: ${formatTime(day.start_time)} – ${formatTime(day.end_time)}.`);
      return;
    }
    const { data: planned } = await supabase
      .from('bookings')
      .select('booking_date')
      .gte('booking_date', toDateKey(new Date()))
      .in('status', ['pending', 'confirmed']);
    const left = (planned ?? []).filter(
      (row) => new Date(`${row.booking_date}T12:00:00`).getDay() === day.day_of_week,
    ).length;
    toast(
      left > 0
        ? `${name} is gesloten voor nieuwe boekingen. Let op: er ${left === 1 ? 'staat' : 'staan'} nog ${countLabel(left)} op een ${name.toLowerCase()}.`
        : `${name} is gesloten.`,
    );
  }

  function changeDay(dayOfWeek: number, patch: Partial<WeeklyDay>, persist: boolean) {
    const next = { ...(weekly[dayOfWeek] ?? defaultDay(dayOfWeek)), ...patch };
    setWeekly((previous) => ({ ...previous, [dayOfWeek]: next }));
    if (persist) void saveDay(next);
  }

  function changeForm(patch: Partial<OverrideForm>) {
    setConflicts(null);
    setFormError(null);
    setForm((previous) => ({ ...previous, ...patch }));
  }

  /** Zet de dagen terug zoals ze waren: nieuwe uitzonderingen weg, vorige opnieuw erin. */
  async function restore(dates: string[], previous: DateOverrideRow[]) {
    const { error: deleteError } = await supabase
      .from('date_overrides')
      .delete()
      .in('specific_date', dates);
    const { error: insertError } =
      deleteError || previous.length === 0
        ? { error: null }
        : await supabase.from('date_overrides').insert(previous);
    if (deleteError || insertError) {
      toast('Ongedaan maken mislukt. Kijk de lijst even na.', { tone: 'error' });
    } else {
      toast('Ongedaan gemaakt.');
    }
    await loadAll();
  }

  async function addOverride(confirmed: boolean) {
    const until = form.until || form.date;
    if (!form.date) {
      setFormError('Kies eerst een datum.');
      return;
    }
    if (form.date < toDateKey(new Date())) {
      setFormError('Deze datum is al voorbij.');
      return;
    }
    if (until < form.date) {
      setFormError('De laatste dag ligt vóór de eerste dag.');
      return;
    }
    const dates = datesBetween(form.date, until);
    if (dates.length > MAX_PERIOD_DAYS) {
      setFormError(`Een periode kan hoogstens ${MAX_PERIOD_DAYS} dagen duren.`);
      return;
    }
    if (form.open && !isValidWindow(form.start, form.end)) {
      setFormError('Het beginuur moet vóór het einduur liggen.');
      return;
    }
    setFormError(null);
    setBusy(true);

    if (!form.open && !confirmed) {
      const { count, error: countError } = await supabase
        .from('bookings')
        .select('id', { count: 'exact', head: true })
        .gte('booking_date', form.date)
        .lte('booking_date', until)
        .in('status', ['pending', 'confirmed']);
      if (countError) {
        setBusy(false);
        setFormError('Nakijken of er afspraken staan is mislukt. Probeer opnieuw.');
        return;
      }
      if (count) {
        setBusy(false);
        setConflicts(count);
        return;
      }
    }

    const previous = (overrides ?? []).filter((row) => dates.includes(row.specific_date));
    const { error } = await supabase.from('date_overrides').upsert(
      dates.map((date) => ({
        specific_date: date,
        is_available: form.open,
        start_time: form.open ? form.start : null,
        end_time: form.open ? form.end : null,
        note: form.note.trim() || null,
      })),
      { onConflict: 'specific_date' },
    );
    setBusy(false);

    if (error) {
      setFormError('Opslaan mislukt. Probeer opnieuw.');
      return;
    }
    toast(`${periodLabel(form.date, until)}: ${form.open ? 'open' : 'gesloten'}.`, {
      action: { label: 'Ongedaan maken', run: () => void restore(dates, previous) },
    });
    changeForm({ note: '', until: '' });
    await loadAll();
  }

  async function removePeriod(period: Period) {
    const dates = period.rows.map((row) => row.specific_date);
    const { error } = await supabase.from('date_overrides').delete().in('specific_date', dates);
    if (error) {
      toast('Verwijderen mislukt. Probeer opnieuw.', { tone: 'error' });
      return;
    }
    toast(`Uitzondering weg. Voor ${periodLabel(period.from, period.until)} geldt weer de vaste week.`, {
      action: { label: 'Ongedaan maken', run: () => void restore(dates, period.rows) },
    });
    await loadAll();
  }

  if (loadError && saved === null) {
    return (
      <div role="alert" className="space-y-3">
        <p className="text-sm text-red-700">
          Beschikbaarheid laden mislukt. Controleer je internetverbinding.
        </p>
        <button type="button" onClick={() => void loadAll()} className={BUTTON_SECONDARY}>
          Opnieuw proberen
        </button>
      </div>
    );
  }
  if (saved === null) {
    return (
      <p role="status" className="text-sm text-primary/70">
        Beschikbaarheid laden…
      </p>
    );
  }

  const periods = groupPeriods(overrides ?? []);

  return (
    <div className="space-y-10">
      <section aria-labelledby="weekly-heading" className="space-y-3">
        <h2 id="weekly-heading" className={SECTION_LABEL}>
          Vaste week
        </h2>
        <p className="text-sm text-primary/75">
          Klanten kunnen enkel boeken op dagen die open staan. Wijzigingen worden meteen opgeslagen.
        </p>
        <ul className={`${CARD_CLASS} divide-y divide-taupe/30 !py-1`}>
          {WEEK_ORDER.map(({ dayOfWeek, name }) => {
            const day = weekly[dayOfWeek] ?? defaultDay(dayOfWeek);
            return (
              <li
                key={dayOfWeek}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 sm:flex-nowrap"
              >
                <span className="w-24 font-medium text-primary">{name}</span>
                {day.is_active ? (
                  <div className="order-last flex w-full items-center gap-2 pb-2 sm:order-none sm:w-auto sm:flex-1 sm:pb-0">
                    <input
                      type="time"
                      aria-label={`${name}, beginuur`}
                      value={day.start_time.slice(0, 5)}
                      onChange={(event) =>
                        changeDay(dayOfWeek, { start_time: event.target.value }, false)
                      }
                      onBlur={() => void saveDay(day)}
                      className={`${INPUT_CLASS} min-w-0 !px-3 sm:max-w-40`}
                    />
                    <span aria-hidden="true" className="text-primary/70">
                      –
                    </span>
                    <input
                      type="time"
                      aria-label={`${name}, einduur`}
                      value={day.end_time.slice(0, 5)}
                      onChange={(event) =>
                        changeDay(dayOfWeek, { end_time: event.target.value }, false)
                      }
                      onBlur={() => void saveDay(day)}
                      className={`${INPUT_CLASS} min-w-0 !px-3 sm:max-w-40`}
                    />
                  </div>
                ) : (
                  <span className="flex-1 text-sm text-primary/70">Gesloten</span>
                )}
                <Switch
                  checked={day.is_active}
                  label={`${name} open`}
                  onChange={() => changeDay(dayOfWeek, { is_active: !day.is_active }, true)}
                />
              </li>
            );
          })}
        </ul>
      </section>

      <BlocksSection />

      <section aria-labelledby="override-heading" className="space-y-4">
        <h2 id="override-heading" className={SECTION_LABEL}>
          Verlof en losse dagen
        </h2>

        {periods.length === 0 ? (
          <p className="text-sm text-primary/75">Geen uitzonderingen gepland.</p>
        ) : (
          <ul className="space-y-2">
            {periods.map((period) => {
              const row = period.rows[0];
              const label = periodLabel(period.from, period.until);
              return (
                <li
                  key={row.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-taupe/40 bg-card py-2 pl-4 pr-2"
                >
                  <div className="text-sm text-primary">
                    <p className="font-medium first-letter:uppercase">{label}</p>
                    <p className="text-primary/75">
                      {row.is_available && row.start_time && row.end_time
                        ? `Open ${formatTime(row.start_time)} – ${formatTime(row.end_time)}`
                        : 'Gesloten'}
                      {row.note ? ` · ${row.note}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void removePeriod(period)}
                    aria-label={`Verwijder uitzondering voor ${label}`}
                    className={`inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-full text-primary/75 hover:bg-canvas ${FOCUS_RING}`}
                  >
                    <Trash2 aria-hidden="true" className="h-5 w-5" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <form
          onSubmit={(event: FormEvent<HTMLFormElement>) => {
            event.preventDefault();
            void addOverride(false);
          }}
          className={`${CARD_CLASS} space-y-4`}
        >
          <div role="group" aria-label="Wat wil je doen?" className="grid grid-cols-2 gap-2">
            <button
              type="button"
              aria-pressed={!form.open}
              onClick={() => changeForm({ open: false })}
              className={`${form.open ? BUTTON_SECONDARY : BUTTON_PRIMARY} !px-3`}
            >
              Sluiten of verlof
            </button>
            <button
              type="button"
              aria-pressed={form.open}
              onClick={() => changeForm({ open: true })}
              className={`${form.open ? BUTTON_PRIMARY : BUTTON_SECONDARY} !px-3`}
            >
              Extra open
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm text-primary/80">
              Eerste dag
              <input
                type="date"
                required
                min={toDateKey(new Date())}
                value={form.date}
                onChange={(event) => changeForm({ date: event.target.value })}
                className={`mt-2 ${INPUT_CLASS}`}
              />
            </label>
            <label className="block text-sm text-primary/80">
              Laatste dag (leeg = één dag)
              <input
                type="date"
                min={form.date}
                value={form.until}
                onChange={(event) => changeForm({ until: event.target.value })}
                className={`mt-2 ${INPUT_CLASS}`}
              />
            </label>
          </div>

          {form.open && (
            <div className="grid grid-cols-2 gap-3">
              <label className="text-sm text-primary/80">
                Beginuur
                <input
                  type="time"
                  required
                  value={form.start}
                  onChange={(event) => changeForm({ start: event.target.value })}
                  className={`mt-2 ${INPUT_CLASS}`}
                />
              </label>
              <label className="text-sm text-primary/80">
                Einduur
                <input
                  type="time"
                  required
                  value={form.end}
                  onChange={(event) => changeForm({ end: event.target.value })}
                  className={`mt-2 ${INPUT_CLASS}`}
                />
              </label>
            </div>
          )}

          <label className="block text-sm text-primary/80">
            Notitie (optioneel)
            <input
              type="text"
              maxLength={120}
              value={form.note}
              onChange={(event) => changeForm({ note: event.target.value })}
              placeholder="Bv. kerstverlof"
              className={`mt-2 ${INPUT_CLASS}`}
            />
            <span className="mt-1 block text-xs text-primary/70">
              Schrijf hier niets privé: deze notitie is technisch ook buiten het beheer op te vragen.
            </span>
          </label>

          {formError && (
            <p role="alert" className="text-sm font-medium text-red-700">
              {formError}
            </p>
          )}

          {conflicts !== null ? (
            <div role="alert" className="space-y-3 rounded-2xl bg-red-50 p-4 text-sm text-red-900">
              <p>
                Er {conflicts === 1 ? 'staat' : 'staan'} nog {countLabel(conflicts)} in deze periode.
                Sluiten annuleert ze niet: verwittig die klanten zelf via de{' '}
                <a href={adminHref('agenda')} className="underline underline-offset-4">
                  agenda
                </a>
                .
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void addOverride(true)}
                  className={BUTTON_PRIMARY}
                >
                  Toch sluiten
                </button>
                <button type="button" onClick={() => setConflicts(null)} className={BUTTON_SECONDARY}>
                  Niet sluiten
                </button>
              </div>
            </div>
          ) : (
            <button type="submit" disabled={busy} className={`${BUTTON_PRIMARY} w-full`}>
              {busy ? 'Opslaan…' : form.open ? 'Openzetten' : 'Sluiten'}
            </button>
          )}
        </form>
      </section>

      <BookingWindowSettings />
    </div>
  );
}
