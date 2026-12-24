'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { DAYS_AHEAD_KEY, HOLIDAYS_KEY, parseDaysAhead } from '@/lib/whitelist';
import { CARD_CLASS, INPUT_CLASS } from '@/lib/admin/ui';

const WEEK_OPTIONS = [2, 4, 6, 8, 10, 12, 16, 26];

/** Hoe ver vooruit klanten boeken, en of feestdagen dicht zijn. De database dwingt dit af. */
export default function BookingWindowSettings() {
  const [days, setDays] = useState<number | null>(null);
  const [holidaysClosed, setHolidaysClosed] = useState(true);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  useEffect(() => {
    supabase
      .from('site_settings')
      .select('key, value')
      .in('key', [DAYS_AHEAD_KEY, HOLIDAYS_KEY])
      .then(({ data, error }) => {
        if (error) {
          setMessage({ text: 'De instellingen konden niet worden geladen.', error: true });
          return;
        }
        const value = (key: string) => data.find((row) => row.key === key)?.value;
        setDays(parseDaysAhead(value(DAYS_AHEAD_KEY)));
        setHolidaysClosed(value(HOLIDAYS_KEY) !== 'false');
      });
  }, []);

  async function save(key: string, value: string, undo: () => void) {
    setMessage(null);
    const { error } = await supabase
      .from('site_settings')
      .upsert({ key, value }, { onConflict: 'key' });
    if (error) undo();
    setMessage(
      error
        ? { text: 'Opslaan is niet gelukt. Probeer het opnieuw.', error: true }
        : { text: 'Opgeslagen.', error: false },
    );
  }

  const weeks = days === null ? [] : WEEK_OPTIONS.map((count) => count * 7);
  if (days !== null && !weeks.includes(days)) weeks.push(days);

  return (
    <section className={`${CARD_CLASS} space-y-4`} aria-labelledby="boekvenster-titel">
      <h2 id="boekvenster-titel" className="font-serif text-xl text-primary">
        Online boeken
      </h2>
      {days !== null && (
        <>
          <label className="block text-sm text-primary/80">
            Klanten kunnen boeken tot
            <select
              value={days}
              onChange={(event) => {
                const previous = days;
                const next = Number(event.target.value);
                setDays(next);
                void save(DAYS_AHEAD_KEY, String(next), () => setDays(previous));
              }}
              className={`mt-2 ${INPUT_CLASS}`}
            >
              {weeks.map((count) => (
                <option key={count} value={count}>
                  {count % 7 === 0 ? `${count / 7} weken vooruit` : `${count} dagen vooruit`}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-h-12 items-center gap-3 text-sm text-primary/80">
            <input
              type="checkbox"
              checked={holidaysClosed}
              onChange={(event) => {
                const next = event.target.checked;
                setHolidaysClosed(next);
                void save(HOLIDAYS_KEY, String(next), () => setHolidaysClosed(!next));
              }}
              className="h-5 w-5 shrink-0 accent-accent"
            />
            Gesloten op Belgische feestdagen
          </label>
          <p className="text-sm text-primary/70">
            Wil je op een feestdag toch werken? Voeg voor die dag een uitzondering toe.
          </p>
        </>
      )}
      <p
        role={message?.error ? 'alert' : 'status'}
        className={`text-sm ${message?.error ? 'text-red-700' : 'text-primary/70'}`}
      >
        {message?.text}
      </p>
    </section>
  );
}
