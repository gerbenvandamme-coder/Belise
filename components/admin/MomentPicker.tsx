'use client';

import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { fromMinutes, toMinutes } from '@/lib/admin/bookings';
import { addDays, formatRelativeDate, formatTime } from '@/lib/admin/format';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, INPUT_CLASS } from '@/lib/admin/ui';
import { getSalonNow } from '@/lib/bookings/availability';
import type { BookingRow } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';

type Busy = Pick<BookingRow, 'id' | 'start_time' | 'end_time'>;
type DayData = { key: string; slots: string[]; busy: Busy[] };

type MomentPickerProps = {
  date: string;
  /** 'HH:MM', of leeg zolang er niets gekozen is. */
  time: string;
  durationMin: number;
  /** De afspraak die verplaatst wordt: haar huidige uur telt niet als bezet. */
  ignoreBookingId?: string;
  onChange: (moment: { date: string; time: string }) => void;
  /** Verhoog dit getal om de vrije uren opnieuw op te halen. */
  refreshToken?: number;
};

/** Dag kiezen, daarna een vrij uur of een eigen uur. De database weigert altijd een overlap. */
export default function MomentPicker({
  date,
  time,
  durationMin,
  ignoreBookingId,
  onChange,
  refreshToken = 0,
}: MomentPickerProps) {
  const today = getSalonNow().dateKey;
  const [data, setData] = useState<DayData | null>(null);
  const [failed, setFailed] = useState(false);
  const [ownTime, setOwnTime] = useState(false);
  const key = `${date}|${durationMin}|${refreshToken}`;

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    Promise.all([
      supabase.rpc('admin_free_slots', {
        p_date: date,
        p_duration_min: durationMin,
        p_ignore_booking: ignoreBookingId ?? null,
      }),
      supabase
        .from('bookings')
        .select('id, start_time, end_time')
        .eq('booking_date', date)
        .in('status', ['pending', 'confirmed'])
        .order('start_time', { ascending: true }),
    ]).then(([slots, bookings]) => {
      if (cancelled) return;
      if (slots.error || bookings.error) {
        setFailed(true);
        return;
      }
      setData({
        key,
        slots: (slots.data ?? []).map((row) => formatTime(row.slot_time)),
        busy: (bookings.data ?? []).filter((booking) => booking.id !== ignoreBookingId),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [date, durationMin, ignoreBookingId, key]);

  const current = data?.key === key ? data : null;
  const start = time ? toMinutes(time) : null;
  const overlap =
    start === null
      ? undefined
      : current?.busy.find(
          (booking) =>
            start < toMinutes(booking.end_time) && start + durationMin > toMinutes(booking.start_time),
        );
  const unusual = current !== null && start !== null && !overlap && !current.slots.includes(time);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label="Vorige dag"
          disabled={date <= today}
          onClick={() => onChange({ date: addDays(date, -1), time: '' })}
          className={`${BUTTON_SECONDARY} !px-3`}
        >
          <ChevronLeft size={20} aria-hidden="true" />
        </button>
        <input
          type="date"
          aria-label="Dag van de afspraak"
          required
          min={today}
          value={date}
          onChange={(event) => event.target.value && onChange({ date: event.target.value, time: '' })}
          className={`${INPUT_CLASS} min-w-0 flex-1`}
        />
        <button
          type="button"
          aria-label="Volgende dag"
          onClick={() => onChange({ date: addDays(date, 1), time: '' })}
          className={`${BUTTON_SECONDARY} !px-3`}
        >
          <ChevronRight size={20} aria-hidden="true" />
        </button>
      </div>

      <div className="text-sm text-primary/80">
        <p className="font-medium text-primary first-letter:uppercase">
          {formatRelativeDate(date, today)}
        </p>
        {current && (
          <p>
            {current.busy.length === 0
              ? 'Nog geen afspraken op deze dag.'
              : `Al bezet: ${current.busy
                  .map((booking) => `${formatTime(booking.start_time)}–${formatTime(booking.end_time)}`)
                  .join(', ')}.`}
          </p>
        )}
      </div>

      {failed && (
        <p role="alert" className="text-sm text-red-700">
          Vrije uren laden mislukt. Kies een andere dag of probeer opnieuw.
        </p>
      )}
      {!failed && current === null && (
        <p role="status" className="text-sm text-primary/70">
          Vrije uren laden…
        </p>
      )}
      {current !== null && current.slots.length === 0 && (
        <p className="text-sm text-primary/80">
          Geen vrij uur binnen je openingsuren. Kies een andere dag of vul zelf een uur in.
        </p>
      )}
      {current !== null && current.slots.length > 0 && (
        <div role="group" aria-label="Vrije uren" className="grid grid-cols-4 gap-2 sm:grid-cols-6">
          {current.slots.map((slot) => (
            <button
              key={slot}
              type="button"
              aria-pressed={slot === time}
              onClick={() => {
                setOwnTime(false);
                onChange({ date, time: slot });
              }}
              className={`${slot === time ? BUTTON_PRIMARY : BUTTON_SECONDARY} !px-0 tabular-nums`}
            >
              {slot}
            </button>
          ))}
        </div>
      )}

      {ownTime ? (
        <label className="block text-sm text-primary/80">
          Eigen uur
          <input
            type="time"
            value={time}
            onChange={(event) => onChange({ date, time: event.target.value })}
            className={`mt-2 ${INPUT_CLASS} sm:max-w-40`}
          />
        </label>
      ) : (
        <button type="button" onClick={() => setOwnTime(true)} className={BUTTON_SECONDARY}>
          Ander uur invullen
        </button>
      )}

      {start !== null && (
        <p role="status" className="text-sm text-primary/80">
          Van {time} tot {fromMinutes(start + durationMin)}.
          {unusual &&
            ' Dit valt buiten je openingsuren, op geblokkeerde uren of vlak naast een andere afspraak. Je mag het toch inplannen.'}
        </p>
      )}
      {overlap && (
        <p role="alert" className="text-sm font-medium text-red-700">
          Dit overlapt met de afspraak van {formatTime(overlap.start_time)} tot{' '}
          {formatTime(overlap.end_time)}. Kies een ander uur.
        </p>
      )}
    </div>
  );
}
