-- Boekvenster, feestdagen en tweestapsverificatie voor beheerders (25/12/2026)
--
-- * Klanten boeken hoogstens een aantal dagen vooruit (standaard 56, instelbaar in het beheer).
-- * Belgische feestdagen zijn dicht, tenzij de salon die dag zelf openzet met een uitzondering.
-- * Een beheerder met tweestapsverificatie krijgt pas beheerdersrechten na de code.
-- Vereist: alle migraties t.e.m. 20261224. Herhaalbaar, maar niet meer uitvoeren na een latere migratie die
-- get_available_slots vervangt.

-- 1. Instellingen --------------------------------------------------------------
insert into public.site_settings (key, value)
values ('booking_days_ahead', '56'), ('closed_on_holidays', 'true')
on conflict (key) do nothing;

-- 2. Belgische wettelijke feestdagen. Zelfde lijst als lib/schedule.ts. ---------
create or replace function public.is_belgian_holiday(p_date date)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  y int := extract(year from p_date)::int;
  a int := y % 19;
  b int := y / 100;
  c int := y % 100;
  g int := (b - (b + 8) / 25 + 1) / 3;
  h int := (19 * a + b - b / 4 - g + 15) % 30;
  l int := (32 + 2 * (b % 4) + 2 * (c / 4) - h - c % 4) % 7;
  m int := (a + 11 * h + 22 * l) / 451;
  v_easter date := make_date(y, (h + l - 7 * m + 114) / 31, (h + l - 7 * m + 114) % 31 + 1);
begin
  return to_char(p_date, 'MM-DD') in ('01-01', '05-01', '07-21', '08-15', '11-01', '11-11', '12-25')
    or p_date - v_easter in (1, 39, 50); -- Paasmaandag, Hemelvaart, Pinkstermaandag
end;
$$;

-- 3. Mag een klant op deze dag boeken? ------------------------------------------
create or replace function public.is_bookable_date(p_date date)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Europe/Brussels')::date;
  v_days int;
  v_open boolean;
begin
  -- Een onleesbare instelling valt terug op 56 dagen; nooit op 'onbeperkt'.
  select case when s.value ~ '^[0-9]{1,3}$' then s.value::int end into v_days
  from public.site_settings s where s.key = 'booking_days_ahead';
  v_days := coalesce(v_days, 56);

  if p_date is null or p_date < v_today or p_date > v_today + v_days then
    return false;
  end if;

  select o.is_available into v_open from public.date_overrides o where o.specific_date = p_date;
  if found then
    return v_open;
  end if;

  if public.is_belgian_holiday(p_date) and not exists (
    select 1 from public.site_settings s where s.key = 'closed_on_holidays' and s.value = 'false'
  ) then
    return false;
  end if;

  return exists (
    select 1 from public.weekly_availability w
    where w.day_of_week = extract(dow from p_date)::int and w.is_active
  );
end;
$$;

revoke execute on function public.is_belgian_holiday(date), public.is_bookable_date(date) from public, anon, authenticated;
grant execute on function public.is_bookable_date(date) to anon, authenticated;

-- 4. Vrije starttijden: zelfde berekening als voorheen, na de controle hierboven. --
create or replace function public.get_available_slots(p_date date, p_duration_min int)
returns table (slot_time time)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_open time;
  v_close time;
  v_buffer interval := interval '15 minutes';
  v_duration interval;
begin
  if p_date is null or p_duration_min is null or p_duration_min not between 15 and 480 then
    raise exception 'Ongeldige datum of duur.' using errcode = '22023';
  end if;
  if not public.is_bookable_date(p_date) then return; end if;

  v_duration := make_interval(mins => p_duration_min);

  -- Een datum-uitzondering gaat voor op het vaste weekrooster.
  select o.start_time, o.end_time into v_open, v_close
  from public.date_overrides o where o.specific_date = p_date;
  if not found then
    select w.start_time, w.end_time into v_open, v_close
    from public.weekly_availability w
    where w.day_of_week = extract(dow from p_date)::int and w.is_active;
  end if;

  return query
  select candidate.slot_start::time
  from generate_series(
    p_date + v_open,
    p_date + v_close - v_duration,
    interval '15 minutes'
  ) as candidate(slot_start)
  where candidate.slot_start >= (now() at time zone 'Europe/Brussels')
    and not exists (
      select 1
      from public.bookings b
      where b.booking_date = p_date
        and b.status in ('pending', 'confirmed')
        and candidate.slot_start < (p_date + b.end_time) + v_buffer
        and candidate.slot_start + v_duration + v_buffer > (p_date + b.start_time)
    )
  order by candidate.slot_start;
end;
$$;

revoke execute on function public.get_available_slots(date, int) from public, anon;
grant execute on function public.get_available_slots(date, int) to anon, authenticated;

-- 5. Beheerdersrechten pas na de tweede stap, als die is ingesteld. --------------
-- Alle RLS-regels gebruiken is_admin(), dus een gestolen wachtwoord of mailbox volstaat dan niet.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid() and p.role = 'admin'
  )
  and (
    coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
    or not exists (
      select 1 from auth.mfa_factors f
      where f.user_id = auth.uid() and f.status = 'verified'
    )
  );
$$;
