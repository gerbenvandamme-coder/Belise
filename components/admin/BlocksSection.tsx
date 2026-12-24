'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Trash2 } from 'lucide-react';
import { useToast } from '@/components/admin/Toast';
import { formatDate, formatTime } from '@/lib/admin/format';
import {
  BUTTON_PRIMARY,
  BUTTON_SECONDARY,
  CARD_CLASS,
  FOCUS_RING,
  INPUT_CLASS,
  SECTION_LABEL,
} from '@/lib/admin/ui';
import { getSalonNow } from '@/lib/bookings/availability';
import type { TimeBlockRow } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';

// Maandag eerst. Waarden volgen Date.getDay(): 0 = zondag.
const WEEK_DAYS: { value: number; short: string; name: string }[] = [
  { value: 1, short: 'Ma', name: 'maandag' },
  { value: 2, short: 'Di', name: 'dinsdag' },
  { value: 3, short: 'Wo', name: 'woensdag' },
  { value: 4, short: 'Do', name: 'donderdag' },
  { value: 5, short: 'Vr', name: 'vrijdag' },
  { value: 6, short: 'Za', name: 'zaterdag' },
  { value: 0, short: 'Zo', name: 'zondag' },
];

type NewBlock = Omit<TimeBlockRow, 'id' | 'created_at'>;

function whenLabel(block: Pick<TimeBlockRow, 'specific_date' | 'day_of_week'>): string {
  if (block.specific_date) return formatDate(block.specific_date);
  return `Elke ${WEEK_DAYS.find((day) => day.value === block.day_of_week)?.name ?? 'week'}`;
}

/** Eerst de wekelijkse blokken van maandag tot zondag, daarna de losse dagen op datum. */
function sortBlocks(blocks: readonly TimeBlockRow[]): TimeBlockRow[] {
  const rank = (block: TimeBlockRow) =>
    block.specific_date ?? `0${((block.day_of_week ?? 0) + 6) % 7}`;
  return [...blocks].sort((a, b) =>
    `${rank(a)}${a.start_time}`.localeCompare(`${rank(b)}${b.start_time}`),
  );
}

/** Pauzes en andere uren waarop klanten niet kunnen boeken, terwijl de dag zelf open blijft. */
export default function BlocksSection() {
  const toast = useToast();
  const today = getSalonNow().dateKey;
  const [blocks, setBlocks] = useState<TimeBlockRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [weekly, setWeekly] = useState(false);
  const [date, setDate] = useState(today);
  const [days, setDays] = useState<number[]>([]);
  const [start, setStart] = useState('12:00');
  const [end, setEnd] = useState('13:00');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: loadError } = await supabase
      .from('time_blocks')
      .select('*')
      .or(`specific_date.is.null,specific_date.gte.${today}`);
    setFailed(Boolean(loadError));
    if (!loadError) setBlocks(sortBlocks(data ?? []));
  }, [today]);

  useEffect(() => {
    void load();
  }, [load]);

  /** Aantal geplande afspraken dat in de nieuwe blokken valt. Null als dat niet te bepalen is. */
  async function countAppointments(rows: readonly NewBlock[]): Promise<number | null> {
    const { data, error: countError } = await supabase
      .from('bookings')
      .select('booking_date')
      .gte('booking_date', today)
      .in('status', ['pending', 'confirmed'])
      .lt('start_time', end)
      .gt('end_time', start);
    if (countError) return null;
    return (data ?? []).filter((booking) =>
      rows.some((row) =>
        row.specific_date
          ? row.specific_date === booking.booking_date
          : row.day_of_week === new Date(`${booking.booking_date}T12:00:00`).getDay(),
      ),
    ).length;
  }

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problem =
      !start || !end || start >= end
        ? 'Het beginuur moet vóór het einduur liggen.'
        : weekly && days.length === 0
          ? 'Kies minstens één weekdag.'
          : !weekly && !date
            ? 'Kies een datum.'
            : !weekly && date < today
              ? 'Deze datum is al voorbij.'
              : null;
    setError(problem);
    if (problem) return;

    const shared = { start_time: start, end_time: end, note: note.trim() || null };
    const rows: NewBlock[] = weekly
      ? days.map((day) => ({ ...shared, specific_date: null, day_of_week: day }))
      : [{ ...shared, specific_date: date, day_of_week: null }];

    setSaving(true);
    const { error: saveError } = await supabase.from('time_blocks').insert(rows);
    if (saveError) {
      setSaving(false);
      setError('Blokkeren mislukt. Probeer opnieuw.');
      return;
    }
    const planned = await countAppointments(rows);
    setSaving(false);
    setNote('');
    setDays([]);
    toast(
      planned
        ? `Geblokkeerd van ${start} tot ${end}. Let op: er ${planned === 1 ? 'staat al 1 afspraak' : `staan al ${planned} afspraken`} op dat uur. Die ${planned === 1 ? 'blijft' : 'blijven'} staan.`
        : `Geblokkeerd van ${start} tot ${end}. Klanten kunnen dan niet boeken.`,
    );
    await load();
  }

  async function remove(block: TimeBlockRow) {
    const { error: removeError } = await supabase.from('time_blocks').delete().eq('id', block.id);
    if (removeError) {
      toast('Verwijderen mislukt. Probeer opnieuw.', { tone: 'error' });
      return;
    }
    toast('Deze uren zijn weer vrij om te boeken.', {
      action: {
        label: 'Ongedaan maken',
        run: () =>
          void supabase
            .from('time_blocks')
            .insert(block)
            .then(({ error: undoError }) => {
              if (undoError) toast('Ongedaan maken mislukt.', { tone: 'error' });
              void load();
            }),
      },
    });
    await load();
  }

  return (
    <section aria-labelledby="blocks-heading" className="space-y-4">
      <h2 id="blocks-heading" className={SECTION_LABEL}>
        Uren blokkeren
      </h2>
      <p className="text-sm text-primary/75">
        Voor een pauze, een boodschap of een halve dag vrij. De dag blijft open, maar op die uren kan
        niemand online boeken.
      </p>

      {failed && (
        <p role="alert" className="text-sm text-red-700">
          Geblokkeerde uren laden mislukt. Herlaad de pagina.
        </p>
      )}
      {blocks !== null && blocks.length > 0 && (
        <ul className="space-y-2">
          {blocks.map((block) => {
            const label = whenLabel(block);
            const hours = `${formatTime(block.start_time)} – ${formatTime(block.end_time)}`;
            return (
              <li
                key={block.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-taupe/40 bg-card py-2 pl-4 pr-2"
              >
                <div className="min-w-0 text-sm text-primary">
                  <p className="font-medium first-letter:uppercase">{label}</p>
                  <p className="break-words text-primary/75">
                    {hours}
                    {block.note ? ` · ${block.note}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void remove(block)}
                  aria-label={`Verwijder blokkering ${label}, ${hours}`}
                  className={`inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-full text-primary/75 hover:bg-canvas ${FOCUS_RING}`}
                >
                  <Trash2 aria-hidden="true" className="h-5 w-5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <form onSubmit={add} className={`${CARD_CLASS} space-y-4`}>
        <div role="group" aria-label="Hoe vaak?" className="grid grid-cols-2 gap-2">
          <button
            type="button"
            aria-pressed={!weekly}
            onClick={() => setWeekly(false)}
            className={`${weekly ? BUTTON_SECONDARY : BUTTON_PRIMARY} !px-3`}
          >
            Eén dag
          </button>
          <button
            type="button"
            aria-pressed={weekly}
            onClick={() => setWeekly(true)}
            className={`${weekly ? BUTTON_PRIMARY : BUTTON_SECONDARY} !px-3`}
          >
            Elke week
          </button>
        </div>

        {weekly ? (
          <div role="group" aria-label="Weekdagen" className="grid grid-cols-7 gap-1.5">
            {WEEK_DAYS.map((day) => {
              const picked = days.includes(day.value);
              return (
                <button
                  key={day.value}
                  type="button"
                  aria-pressed={picked}
                  aria-label={day.name}
                  onClick={() =>
                    setDays((previous) =>
                      picked ? previous.filter((value) => value !== day.value) : [...previous, day.value],
                    )
                  }
                  className={`${picked ? BUTTON_PRIMARY : BUTTON_SECONDARY} !px-0`}
                >
                  {day.short}
                </button>
              );
            })}
          </div>
        ) : (
          <label className="block text-sm text-primary/80">
            Datum
            <input
              type="date"
              min={today}
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className={`mt-2 ${INPUT_CLASS}`}
            />
          </label>
        )}

        <div className="grid grid-cols-2 gap-3">
          <label className="min-w-0 text-sm text-primary/80">
            Van
            <input
              type="time"
              value={start}
              onChange={(event) => setStart(event.target.value)}
              className={`mt-2 min-w-0 !px-3 ${INPUT_CLASS}`}
            />
          </label>
          <label className="min-w-0 text-sm text-primary/80">
            Tot
            <input
              type="time"
              value={end}
              onChange={(event) => setEnd(event.target.value)}
              className={`mt-2 min-w-0 !px-3 ${INPUT_CLASS}`}
            />
          </label>
        </div>

        <label className="block text-sm text-primary/80">
          Notitie (optioneel, enkel voor jou)
          <input
            type="text"
            maxLength={120}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Bv. middagpauze"
            className={`mt-2 ${INPUT_CLASS}`}
          />
        </label>

        {error && (
          <p role="alert" className="text-sm font-medium text-red-700">
            {error}
          </p>
        )}
        <button type="submit" disabled={saving} className={`${BUTTON_PRIMARY} w-full`}>
          {saving ? 'Blokkeren…' : 'Uren blokkeren'}
        </button>
      </form>
    </section>
  );
}
