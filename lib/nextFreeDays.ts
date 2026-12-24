import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/database.types';

export type FreeDay = {
  /** 'YYYY-MM-DD' */
  dateKey: string;
  /** Eerste vrije uur, 'HH:MM'. */
  firstTime: string;
};

/** Lang genoeg voor een nieuwe set gelnagels, zodat een getoonde dag ook echt bruikbaar is. */
const DURATION_MIN = 90;
const SEARCH_DAYS = 28;
const BATCH = 4;

const BRUSSELS_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Brussels',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** De komende dagen in Belgische tijd (de server draait in UTC), met hun weekdag (0 = zondag). */
function upcomingDays(now: Date): { dateKey: string; weekday: number }[] {
  const start = new Date(`${BRUSSELS_DATE.format(now)}T12:00:00Z`);
  return Array.from({ length: SEARCH_DAYS }, (_, offset) => {
    const day = new Date(start.getTime() + offset * 24 * 60 * 60 * 1000);
    return { dateKey: day.toISOString().slice(0, 10), weekday: day.getUTCDay() };
  });
}

/** Eerstvolgende dagen met een vrij moment. Leeg bij een fout of zonder database. */
export async function fetchNextFreeDays(
  client: SupabaseClient<Database> | null,
  count: number,
): Promise<FreeDay[]> {
  if (!client) return [];
  try {
    const days = upcomingDays(new Date());
    const [weekly, overrides] = await Promise.all([
      client.from('weekly_availability').select('day_of_week').eq('is_active', true),
      client.from('date_overrides').select('specific_date, is_available').gte('specific_date', days[0].dateKey),
    ]);
    if (weekly.error || overrides.error) return [];

    const openWeekdays = new Set((weekly.data ?? []).map((row) => row.day_of_week));
    const exceptions = new Map((overrides.data ?? []).map((row) => [row.specific_date, row.is_available]));
    const open = days.filter((day) => exceptions.get(day.dateKey) ?? openWeekdays.has(day.weekday));

    // Per vier dagen vragen, zodat we stoppen zodra er genoeg gevonden zijn.
    const free: FreeDay[] = [];
    for (let index = 0; index < open.length && free.length < count; index += BATCH) {
      const results = await Promise.all(
        open.slice(index, index + BATCH).map(async ({ dateKey }) => {
          const { data, error } = await client.rpc('get_available_slots', {
            p_date: dateKey,
            p_duration_min: DURATION_MIN,
          });
          const first = error ? undefined : data?.[0]?.slot_time;
          return first ? { dateKey, firstTime: first.slice(0, 5) } : null;
        }),
      );
      free.push(...results.filter((day): day is FreeDay => day !== null));
    }
    return free.slice(0, count);
  } catch {
    return [];
  }
}
