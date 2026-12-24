-- Dagelijkse controle van de bewaartermijnen, op de server (25/12/2026)
--
-- Telt elke nacht wat volgens de privacyverklaring weg moet. Deze versie WIST NIETS.
-- Het wissen zelf gebeurt nog in het beheerpaneel (lib/admin/retention.ts, zelfde termijnen).
-- Vereist: 20261225_boekvenster_en_tweestaps.sql. Herhaalbaar.

create table if not exists public.system_log (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('opruiming', 'backup')),
  ran_at timestamptz not null default now(),
  details jsonb not null default '{}'::jsonb
);
create index if not exists system_log_kind_ran_at_idx on public.system_log (kind, ran_at desc);

alter table public.system_log enable row level security;
revoke all on public.system_log from anon, authenticated;
grant select on public.system_log to authenticated;
drop policy if exists "system_log: admin leest" on public.system_log;
create policy "system_log: admin leest"
  on public.system_log for select to authenticated
  using (public.is_admin());

create or replace function public.report_retention()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Europe/Brussels')::date;
  v_photo_limit date := (v_today - interval '12 months')::date;
  v_client_limit date := (v_today - interval '3 years')::date;
  v_photos int;
  v_orphans int;
  v_clients int;
  v_guests int := 0;
  v_details jsonb;
begin
  -- Foto's bij afspraken van meer dan 12 maanden geleden.
  select count(b.reference_now_path) + count(b.inspiration_path) into v_photos
  from public.bookings b where b.booking_date < v_photo_limit;

  -- Foto's zonder afspraak, bv. na een afgebroken boeking.
  select count(*) into v_orphans
  from storage.objects o
  where o.bucket_id = 'booking-references'
    and o.created_at < now() - interval '1 day'
    and not exists (
      select 1 from public.bookings b
      where o.name in (b.reference_now_path, b.inspiration_path)
    );

  -- Klanten zonder afspraak in de laatste 3 jaar, met een account ouder dan 3 jaar.
  select count(*) into v_clients
  from public.profiles p
  where p.role = 'client'
    and p.created_at < v_client_limit
    and not exists (
      select 1 from public.bookings b
      where b.client_id = p.id and b.booking_date >= v_client_limit
    );

  -- Klanten zonder account; de kolom komt pas met een latere migratie.
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'bookings' and column_name = 'guest_name'
  ) then
    execute 'select count(*) from public.bookings where guest_name is not null and booking_date < $1'
      into v_guests using v_client_limit;
  end if;

  v_details := jsonb_build_object(
    'photos_due', v_photos, 'orphan_photos', v_orphans,
    'clients_due', v_clients, 'guests_due', v_guests
  );
  insert into public.system_log (kind, details) values ('opruiming', v_details);
  delete from public.system_log where ran_at < now() - interval '90 days';
  return v_details;
end;
$$;

revoke execute on function public.report_retention() from public, anon, authenticated;

-- Elke nacht om 02:15 UTC. pg_cron zit in elk Supabase-project; lokaal ontbreekt het.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('belise-bewaartermijnen', '15 2 * * *', 'select public.report_retention()');
  else
    raise notice 'pg_cron ontbreekt: de dagelijkse controle is niet ingepland.';
  end if;
end;
$$;
