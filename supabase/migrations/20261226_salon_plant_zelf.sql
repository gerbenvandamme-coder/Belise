-- Salon plant zelf (26/12/2026)
--
--  1. Uren blokkeren: eenmalig of elke week (tabel time_blocks).
--  2. Vrije uren houden rekening met die blokken, ook voor klanten.
--  3. Afspraken voor wie belt of geen account heeft (guest_name, guest_phone, guest_email).
--  4. De database weigert elke overlap, ook als de salon zelf inplant of verplaatst.
--  5. Zelf inplannen, verplaatsen en gastgegevens wissen.
--  6. Eén mail per verplaatsing.
--  7. Uitleg, tips, volgorde en combinatieregels van behandelingen beheren.
-- Draai dit als laatste, NA 20261225_boekvenster_en_tweestaps.sql. Herhaalbaar: teksten en regels die de salon
-- intussen aanpaste, blijven staan.

-- 1. Uren blokkeren -----------------------------------------------------------------

create table if not exists public.time_blocks (
  id uuid primary key default gen_random_uuid(),
  specific_date date,
  day_of_week int check (day_of_week between 0 and 6), -- 0 = zondag
  start_time time not null,
  end_time time not null,
  note text check (char_length(note) <= 120),
  created_at timestamptz not null default now(),
  constraint time_blocks_window_chk check (start_time < end_time),
  constraint time_blocks_when_chk check (num_nonnulls(specific_date, day_of_week) = 1)
);
create index if not exists time_blocks_date_idx on public.time_blocks (specific_date);

alter table public.time_blocks enable row level security;
revoke all on public.time_blocks from anon, authenticated;
grant select, insert, update, delete on public.time_blocks to authenticated;

drop policy if exists "time_blocks: admin beheert" on public.time_blocks;
create policy "time_blocks: admin beheert"
  on public.time_blocks for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 2. Vrije uren ---------------------------------------------------------------------
-- Eén berekening voor klant en salon. Enkel de functies hieronder roepen ze op.

create or replace function public.day_slots(p_date date, p_duration_min int, p_ignore_booking uuid)
returns table (slot_time time)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_avail boolean;
  v_open time;
  v_close time;
  v_buffer interval := interval '15 minutes';
  v_duration interval := make_interval(mins => p_duration_min);
begin
  -- Een datum-uitzondering gaat voor op het vaste weekrooster.
  select o.is_available, o.start_time, o.end_time
    into v_avail, v_open, v_close
  from public.date_overrides o
  where o.specific_date = p_date;

  if found then
    if not v_avail then
      return;
    end if;
  else
    select w.start_time, w.end_time
      into v_open, v_close
    from public.weekly_availability w
    where w.day_of_week = extract(dow from p_date)::int
      and w.is_active;
    if not found then
      return;
    end if;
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
        and b.id is distinct from p_ignore_booking
        and b.status in ('pending', 'confirmed')
        and candidate.slot_start < (p_date + b.end_time) + v_buffer
        and candidate.slot_start + v_duration + v_buffer > (p_date + b.start_time)
    )
    -- Zonder buffer: een pauze van 12 tot 13 uur laat een afspraak tot 12 uur toe.
    and not exists (
      select 1
      from public.time_blocks t
      where (t.specific_date = p_date or t.day_of_week = extract(dow from p_date)::int)
        and candidate.slot_start < p_date + t.end_time
        and candidate.slot_start + v_duration > p_date + t.start_time
    )
  order by candidate.slot_start;
end;
$$;

revoke execute on function public.day_slots(date, int, uuid) from public, anon, authenticated;

-- Boekvenster en feestdagen komen uit 20261225_boekvenster_en_tweestaps.sql. Is dat bestand nog niet
-- uitgevoerd, dan is elke dag boekbaar, zoals voorheen.
do $$
begin
  if to_regprocedure('public.is_bookable_date(date)') is null then
    create function public.is_bookable_date(p_date date)
    returns boolean language sql stable set search_path = ''
    as 'select p_date is not null';
  end if;
end $$;

create or replace function public.get_available_slots(p_date date, p_duration_min int)
returns table (slot_time time)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_date is null or p_duration_min is null or p_duration_min not between 15 and 480 then
    raise exception 'Ongeldige datum of duur.' using errcode = '22023';
  end if;
  if not public.is_bookable_date(p_date) then
    return;
  end if;
  return query select d.slot_time from public.day_slots(p_date, p_duration_min, null) d;
end;
$$;

revoke execute on function public.get_available_slots(date, int) from public;
grant execute on function public.get_available_slots(date, int) to anon, authenticated;

-- De salon mag verder vooruit en op feestdagen plannen, dus zonder is_bookable_date.
create or replace function public.admin_free_slots(
  p_date date,
  p_duration_min int,
  p_ignore_booking uuid default null
)
returns table (slot_time time)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Enkel de salon kan dit.' using errcode = '42501';
  end if;
  if p_date is null or p_duration_min is null or p_duration_min not between 5 and 720 then
    raise exception 'Ongeldige datum of duur.' using errcode = '22023';
  end if;
  return query select d.slot_time from public.day_slots(p_date, p_duration_min, p_ignore_booking) d;
end;
$$;

revoke execute on function public.admin_free_slots(date, int, uuid) from public, anon;
grant execute on function public.admin_free_slots(date, int, uuid) to authenticated;

-- 3. Klanten zonder account -----------------------------------------------------------

alter table public.bookings add column if not exists guest_name text;
alter table public.bookings add column if not exists guest_phone text;
alter table public.bookings add column if not exists guest_email text;
alter table public.bookings drop constraint if exists bookings_guest_chk;
alter table public.bookings add constraint bookings_guest_chk check (
  num_nonnulls(guest_name, guest_phone, guest_email) = 0
  or (client_id is null and guest_name is not null)
);

-- Bewaartermijn: 3 jaar na de afspraak, zoals in de privacyverklaring.
create or replace function public.erase_old_guests()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  -- Zonder auth.uid() draait dit vanuit onderhoud (pg_cron); anon heeft geen rechten op deze functie.
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'Enkel de salon kan dit.' using errcode = '42501';
  end if;
  update public.bookings
  set guest_name = null, guest_phone = null, guest_email = null, client_notes = null
  where guest_name is not null
    and booking_date < ((now() at time zone 'Europe/Brussels')::date - interval '3 years')::date;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function public.erase_old_guests() from public, anon;
grant execute on function public.erase_old_guests() to authenticated, service_role;

-- Een klant zonder account vraagt om vergeten te worden: alle afspraken met hetzelfde nummer.
create or replace function public.admin_erase_guest(p_booking_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_count int;
begin
  if not public.is_admin() then
    raise exception 'Enkel de salon kan dit.' using errcode = '42501';
  end if;
  select * into v_booking from public.bookings b where b.id = p_booking_id and b.guest_name is not null;
  if not found then
    return 0;
  end if;
  if exists (
    select 1 from public.bookings b
    where b.guest_name is not null
      and (b.id = p_booking_id or b.guest_phone = v_booking.guest_phone)
      and b.status in ('pending', 'confirmed')
  ) then
    raise exception 'GUEST_HAS_OPEN_BOOKING'
      using errcode = 'P0001', hint = 'Annuleer of rond eerst de geplande afspraak af.';
  end if;
  update public.bookings b
  set guest_name = null, guest_phone = null, guest_email = null, client_notes = null
  where b.guest_name is not null
    and (b.id = p_booking_id or b.guest_phone = v_booking.guest_phone);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function public.admin_erase_guest(uuid) from public, anon;
grant execute on function public.admin_erase_guest(uuid) to authenticated;

-- 4. Nooit twee afspraken over elkaar ---------------------------------------------------
-- Vervangt guard_booking_reactivation: geldt nu ook bij inplannen en verplaatsen.
-- Zonder buffer: de salon mag afspraken dicht op elkaar zetten, maar niet over elkaar.

create or replace function public.guard_booking_overlap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status not in ('pending', 'confirmed') then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and old.status in ('pending', 'confirmed')
     and (new.booking_date, new.start_time, new.end_time)
       is not distinct from (old.booking_date, old.start_time, old.end_time) then
    return new;
  end if;

  -- Zelfde slot per dag als create_booking.
  perform pg_advisory_xact_lock(hashtextextended(new.booking_date::text, 0));

  if exists (
    select 1 from public.bookings b
    where b.id <> new.id
      and b.booking_date = new.booking_date
      and b.status in ('pending', 'confirmed')
      and b.start_time < new.end_time
      and b.end_time > new.start_time
  ) then
    raise exception 'SLOT_TAKEN'
      using errcode = 'P0001', hint = 'Op dit uur staat een andere afspraak.';
  end if;
  return new;
end;
$$;

drop trigger if exists bookings_guard_reactivation on public.bookings;
drop trigger if exists bookings_guard_overlap on public.bookings;
create trigger bookings_guard_overlap
  before insert or update of status, booking_date, start_time, end_time on public.bookings
  for each row execute function public.guard_booking_overlap();

-- 5. Zelf inplannen en verplaatsen --------------------------------------------------------

create or replace function public.admin_create_booking(
  p_client_id uuid,
  p_guest_name text,
  p_guest_phone text,
  p_guest_email text,
  p_date date,
  p_start_time time,
  p_duration_min int, -- leeg = de duur uit de tarieven
  p_treatments jsonb, -- [{"id": "...", "length": "short"}]
  p_notes text
)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_guest text := nullif(left(btrim(coalesce(p_guest_name, '')), 120), '');
  v_item jsonb;
  v_service public.services;
  v_length text;
  v_price int;
  v_minutes int;
  v_total_price numeric := 0;
  v_total_min int := 0;
  v_items jsonb := '[]'::jsonb;
  v_row public.bookings;
begin
  if not public.is_admin() then
    raise exception 'Enkel de salon kan dit.' using errcode = '42501';
  end if;
  if (p_client_id is null) = (v_guest is null) then
    raise exception 'Kies een klant of geef een naam in.' using errcode = '22023';
  end if;
  if p_date is null or p_start_time is null
     or p_date < (now() at time zone 'Europe/Brussels')::date then
    raise exception 'Kies een dag en een uur vanaf vandaag.' using errcode = '22023';
  end if;
  if p_treatments is null or jsonb_typeof(p_treatments) <> 'array'
     or jsonb_array_length(p_treatments) not between 1 and 8 then
    raise exception 'Kies 1 tot 8 behandelingen.' using errcode = '22023';
  end if;

  -- Zelfde opbouw als create_booking. Verborgen behandelingen mogen hier wel.
  for v_item in select * from jsonb_array_elements(p_treatments) loop
    select * into v_service from public.services s where s.id = v_item ->> 'id';
    if not found then
      raise exception 'Deze behandeling bestaat niet meer.' using errcode = '22023';
    end if;
    if v_service.length_pricing is null then
      v_length := null;
      v_price := v_service.price_euro;
      v_minutes := v_service.active_duration_min + v_service.processing_duration_min;
    else
      v_length := v_item ->> 'length';
      if v_length is null or v_length not in ('short', 'medium', 'long') then
        raise exception 'Kies een haarlengte voor %.', v_service.title using errcode = '22023';
      end if;
      v_price := (v_service.length_pricing -> v_length ->> 'price_euro')::int;
      v_minutes := (v_service.length_pricing -> v_length ->> 'active_duration_min')::int
        + coalesce((v_service.length_pricing -> v_length ->> 'processing_duration_min')::int, 0);
    end if;
    v_total_price := v_total_price + v_price;
    v_total_min := v_total_min + v_minutes;
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'id', v_service.id,
      'title', v_service.title,
      'label', v_service.title || case v_length
        when 'short' then ' (Kort)' when 'medium' then ' (Midden)' when 'long' then ' (Lang)' else '' end,
      'length', v_length,
      'price_euro', v_price,
      'duration_min', v_minutes
    ));
  end loop;

  v_total_min := coalesce(p_duration_min, v_total_min);
  if v_total_min not between 5 and 720
     or (p_date + p_start_time + make_interval(mins => v_total_min))::date <> p_date then
    raise exception 'Ongeldige duur.' using errcode = '22023';
  end if;

  insert into public.bookings (
    client_id, guest_name, guest_phone, guest_email, treatments,
    booking_date, start_time, end_time, total_price, status, client_notes
  )
  values (
    p_client_id,
    v_guest,
    case when v_guest is not null then nullif(left(btrim(coalesce(p_guest_phone, '')), 40), '') end,
    case when v_guest is not null then nullif(left(lower(btrim(coalesce(p_guest_email, ''))), 200), '') end,
    v_items, p_date, p_start_time, p_start_time + make_interval(mins => v_total_min),
    v_total_price, 'confirmed',
    nullif(left(btrim(coalesce(p_notes, '')), 1000), '')
  )
  returning * into v_row;
  return v_row;
end;
$$;

revoke execute on function public.admin_create_booking(uuid, text, text, text, date, time, int, jsonb, text)
  from public, anon;
grant execute on function public.admin_create_booking(uuid, text, text, text, date, time, int, jsonb, text)
  to authenticated;

-- Verplaatsen bevestigt meteen: de salon sprak het nieuwe moment met de klant af.
create or replace function public.admin_move_booking(
  p_booking_id uuid,
  p_date date,
  p_start_time time,
  p_duration_min int
)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.bookings;
begin
  if not public.is_admin() then
    raise exception 'Enkel de salon kan dit.' using errcode = '42501';
  end if;
  if p_date is null or p_start_time is null
     or p_date < (now() at time zone 'Europe/Brussels')::date then
    raise exception 'Kies een dag en een uur vanaf vandaag.' using errcode = '22023';
  end if;
  if p_duration_min is null or p_duration_min not between 5 and 720
     or (p_date + p_start_time + make_interval(mins => p_duration_min))::date <> p_date then
    raise exception 'Ongeldige duur.' using errcode = '22023';
  end if;

  update public.bookings b
  set booking_date = p_date,
      start_time = p_start_time,
      end_time = p_start_time + make_interval(mins => p_duration_min),
      status = 'confirmed'
  where b.id = p_booking_id and b.status in ('pending', 'confirmed')
  returning * into v_row;
  if not found then
    raise exception 'BOOKING_CHANGED'
      using errcode = 'P0001', hint = 'Deze afspraak is intussen geannuleerd of afgerond.';
  end if;

  delete from public.booking_mails m where m.booking_id = p_booking_id and m.kind = 'moved';
  return v_row;
end;
$$;

revoke execute on function public.admin_move_booking(uuid, date, time, int) from public, anon;
grant execute on function public.admin_move_booking(uuid, date, time, int) to authenticated;

-- 6. Mail bij een verplaatsing ---------------------------------------------------------------

alter table public.booking_mails drop constraint if exists booking_mails_kind_check;
alter table public.booking_mails add constraint booking_mails_kind_check
  check (kind in ('requested', 'confirmed', 'moved', 'salon_cancelled', 'client_cancelled'));

create or replace function public.claim_booking_mail(p_booking_id uuid, p_kind text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_now timestamp := now() at time zone 'Europe/Brussels';
  v_attempts int;
begin
  if auth.uid() is null then
    return false;
  end if;

  select * into v_booking from public.bookings b where b.id = p_booking_id;
  if not found then
    return false;
  end if;
  -- Een herroeping vlak voor de afspraak moet nog bevestigd kunnen worden.
  if p_kind is distinct from 'client_cancelled'
     and (v_booking.booking_date + v_booking.start_time) <= v_now then
    return false;
  end if;

  if p_kind = 'requested' then
    -- Enkel de klant zelf, voor een verse aanvraag.
    if v_booking.client_id is distinct from auth.uid()
       or v_booking.status <> 'pending'
       or v_booking.created_at < now() - interval '15 minutes' then
      return false;
    end if;
  elsif p_kind = 'client_cancelled' then
    -- Enkel de klant zelf, voor een verse herroeping.
    if v_booking.client_id is distinct from auth.uid()
       or v_booking.status <> 'cancelled'
       or v_booking.cancelled_by is distinct from 'client'
       or v_booking.cancelled_at is null
       or v_booking.cancelled_at < now() - interval '15 minutes' then
      return false;
    end if;
  elsif p_kind = 'confirmed' then
    if not public.is_admin() or v_booking.status <> 'confirmed' then
      return false;
    end if;
    -- Na een nieuwe bevestiging mag een latere annulering opnieuw gemeld worden.
    delete from public.booking_mails m
    where m.booking_id = p_booking_id and m.kind in ('salon_cancelled', 'client_cancelled');
  elsif p_kind = 'salon_cancelled' then
    if not public.is_admin() or v_booking.status <> 'cancelled'
       or v_booking.cancelled_by is distinct from 'salon' then
      return false;
    end if;
    delete from public.booking_mails m where m.booking_id = p_booking_id and m.kind = 'confirmed';
  elsif p_kind = 'moved' then
    -- admin_move_booking wist de vorige melding, zodat elke verplaatsing één mail geeft.
    if not public.is_admin() or v_booking.status <> 'confirmed' then
      return false;
    end if;
  else
    return false;
  end if;

  insert into public.booking_mails as m (booking_id, kind, attempts)
  values (p_booking_id, p_kind, 1)
  on conflict (booking_id, kind) do update
    set attempts = m.attempts + 1
    where m.sent_at is null and m.attempts < 3
  returning m.attempts into v_attempts;

  return v_attempts is not null;
end;
$$;

revoke execute on function public.claim_booking_mail(uuid, text) from public, anon;
grant execute on function public.claim_booking_mail(uuid, text) to authenticated;


-- 7. Behandelingen ---------------------------------------------------------------------------

-- Leeg (null) = nog nooit ingevuld; de site valt dan terug op de tekst in de code.
alter table public.services add column if not exists description text;

-- Uitleg en tips per groep. Naam '' = de categorie zelf, voor behandelingen zonder groep.
create table if not exists public.service_groups (
  category_id text not null check (category_id in ('nails', 'waxing', 'hair', 'massage')),
  name text not null default '',
  description text not null default '' check (char_length(description) <= 600),
  tips text[] not null default '{}' check (cardinality(tips) <= 10),
  primary key (category_id, name)
);

-- Behandelingen die niet samen in één afspraak kunnen: uit elke regel kiest een klant er hoogstens één.
create table if not exists public.service_rules (
  id uuid primary key default gen_random_uuid(),
  reason text not null check (btrim(reason) <> '' and char_length(reason) <= 200),
  service_ids text[] not null check (cardinality(service_ids) >= 2),
  sort_order int not null default 0
);

alter table public.service_groups enable row level security;
alter table public.service_rules enable row level security;
revoke all on public.service_groups, public.service_rules from anon, authenticated;
grant select on public.service_groups, public.service_rules to anon, authenticated;
grant insert, update, delete on public.service_groups, public.service_rules to authenticated;

drop policy if exists "service_groups: iedereen leest" on public.service_groups;
create policy "service_groups: iedereen leest"
  on public.service_groups for select to anon, authenticated using (true);
drop policy if exists "service_groups: admin beheert" on public.service_groups;
create policy "service_groups: admin beheert"
  on public.service_groups for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists "service_rules: iedereen leest" on public.service_rules;
create policy "service_rules: iedereen leest"
  on public.service_rules for select to anon, authenticated using (true);
drop policy if exists "service_rules: admin beheert" on public.service_rules;
create policy "service_rules: admin beheert"
  on public.service_rules for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Nieuwe volgorde in één keer, zodat er nooit een halve volgorde bewaard blijft.
create or replace function public.admin_reorder_services(p_ids text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Enkel de salon kan dit.' using errcode = '42501';
  end if;
  update public.services s
  set sort_order = o.position
  from unnest(p_ids) with ordinality as o(id, position)
  where s.id = o.id;
end;
$$;

revoke execute on function public.admin_reorder_services(text[]) from public, anon;
grant execute on function public.admin_reorder_services(text[]) to authenticated;

-- Bewaart uitleg en tips. Een nieuwe naam past meteen alle behandelingen van de groep aan.
create or replace function public.admin_save_service_group(
  p_category_id text,
  p_name text,
  p_new_name text,
  p_description text,
  p_tips text[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new text := btrim(coalesce(p_new_name, ''));
begin
  if not public.is_admin() then
    raise exception 'Enkel de salon kan dit.' using errcode = '42501';
  end if;
  if (p_name = '') <> (v_new = '') then
    raise exception 'Geef de groep een naam.' using errcode = '22023';
  end if;
  if v_new <> p_name then
    if exists (
      select 1 from public.services s where s.category_id = p_category_id and s.group_name = v_new
    ) then
      raise exception 'GROUP_EXISTS' using errcode = 'P0001';
    end if;
    update public.services s set group_name = v_new
    where s.category_id = p_category_id and s.group_name = p_name;
    delete from public.service_groups g where g.category_id = p_category_id and g.name = p_name;
  end if;
  insert into public.service_groups as g (category_id, name, description, tips)
  values (p_category_id, v_new, btrim(coalesce(p_description, '')), coalesce(p_tips, '{}'))
  on conflict (category_id, name) do update
    set description = excluded.description, tips = excluded.tips;
end;
$$;

revoke execute on function public.admin_save_service_group(text, text, text, text, text[]) from public, anon;
grant execute on function public.admin_save_service_group(text, text, text, text, text[]) to authenticated;

-- De teksten en regels die tot nu in de code stonden.
update public.services s
set description = v.description
from (values
  ('gelnagels-nieuwe-set', 'Een volledig nieuwe set op je natuurlijke nagellengte.'),
  ('gelnagels-nieuwe-set-verlenging', 'Nieuwe set waarbij je nagels verlengd worden tot de lengte die je kiest.'),
  ('gelnagels-bijwerking-4-weken', 'Bijwerking van een bestaande set tot 4 weken na de vorige afspraak.'),
  ('gelnagels-bijwerking-plus-4-weken', 'Bijwerking wanneer je vorige afspraak meer dan 4 weken geleden is.'),
  ('manicure', 'Vijlen, vorm geven en nagelriemen verzorgen.'),
  ('manicure-lakken', 'Manicure afgewerkt met een gewone nagellak.'),
  ('verwijderen-gelnagels-biab-manicure', 'Veilig verwijderen van gel, gevolgd door een manicure.'),
  ('supplement-andere-salon', 'Voor nagels die in een andere salon gezet zijn. Voeg dit toe aan je nagelbehandeling.'),
  ('snit', 'Knippen. Je haar wordt niet ter plaatse gewassen.'),
  ('snit-brushing', 'Knippen en afwerken met een brushing.'),
  ('kleur-snit', 'Kleuring van de inplant of het hele haar, met snit.'),
  ('kleur-brushing', 'Kleuring afgewerkt met een brushing.'),
  ('kleur-snit-brushing', 'Het volledige pakket: kleur, snit en brushing.'),
  ('mesches-volledig', 'Mèches over het hele hoofd.'),
  ('mesches-deels', 'Mèches op een deel van het haar.'),
  ('balayage-volledig', 'Balayage over het hele hoofd.'),
  ('balayage-deels', 'Balayage op een deel van het haar.'),
  ('brushing', 'Wassen en föhnen in model.')
) as v(id, description)
where s.id = v.id and s.description is null;

insert into public.service_groups (category_id, name, description, tips)
select v.category_id, v.name, v.description, v.tips
from (values
  ('nails', 'Gelnagels', 'Gelnagels zijn een stevige laag gel op je natuurlijke nagel, eventueel met verlenging. Ze geven een strak, glanzend resultaat in de vorm en lengte die je kiest.',
    array[
      'Bij een bijwerking wordt de uitgroei opgevuld en de vorm opnieuw gezet.',
      'Kom je later dan de termijn in de naam, kies dan de bijwerking met "+".',
      'Gelnagels houden gemiddeld 4 weken.',
      'Breekt er binnen een week een nagel af? Dan herstellen we die gratis.',
      'Laat de toestand van je nagels of huid een behandeling niet toe, dan kan de schoonheidsspecialiste beslissen ze niet (opnieuw) uit te voeren.']::text[]),
  ('nails', 'Manicure & Verwijderen', 'Verzorging van handen en nagels: nagels vijlen en in vorm brengen, nagelriemen verzorgen en eventueel lakken. Ook voor het veilig verwijderen van gel.',
    array[
      'Laat gel altijd vakkundig verwijderen om je natuurlijke nagel te sparen.',
      'Kom je met nagels van een andere salon? Voeg dan het supplement van €5 toe: de verwijdermethode ligt vooraf niet vast.']::text[]),
  ('waxing', '', 'Ontharing met wax voor een gladde huid. De haartjes worden met de wortel verwijderd, waardoor het resultaat langer meegaat dan scheren.',
    array[
      'Je haartjes moeten minstens 1 cm lang zijn, zodat de wax ze goed kan vastnemen.',
      'Kom met een propere, verzorgde huid.',
      'Vermijd zon, sauna en scrubben vlak na de behandeling.']::text[]),
  ('hair', 'Snit & Kleuring', 'Een snit afgestemd op je haartype en gezicht, eventueel gecombineerd met een kleuring en brushing.',
    array[
      'Kleuring doen we vanaf 16 jaar.']::text[]),
  ('hair', 'Technieken & Brushing', 'Mèches en balayage geven licht en diepte aan je haar. Bij mèches worden lokken van aan de inplant gekleurd, balayage geeft een zachtere, verlopen overgang.',
    array[
      'De prijs hangt af van je haarlengte: kies kort, midden of lang bij het boeken.',
      '"Deels" betekent enkel de bovenkant of het gezicht; "volledig" het hele hoofd.',
      'Inwerktijd is inbegrepen in de geplande duur.',
      'Bij brushing en balayage wordt je haar ter plaatse gewassen.',
      'Mèches en balayage doen we vanaf 16 jaar.']::text[]),
  ('massage', '', 'Even helemaal tot rust komen.',
    array[]::text[])
) as v(category_id, name, description, tips)
where not exists (select 1 from public.service_groups);

insert into public.service_rules (sort_order, reason, service_ids)
select v.sort_order, v.reason, v.service_ids
from (values
  (1, 'Je kiest één behandeling voor je handen: elke set is een volledig pakket.',
    array['gelnagels-nieuwe-set', 'gelnagels-nieuwe-set-verlenging', 'gelnagels-bijwerking-4-weken', 'gelnagels-bijwerking-plus-4-weken', 'manicure', 'manicure-lakken', 'verwijderen-gelnagels-biab-manicure']),
  (2, '"Benen volledig" bevat de onderbenen al.',
    array['benen-volledig', 'onderbenen']),
  (3, '"Benen volledig" bevat de bovenbenen al.',
    array['benen-volledig', 'bovenbenen']),
  (4, 'Snit, kleur en brushing zijn pakketten: kies de combinatie die alles bevat wat je wilt.',
    array['snit', 'snit-brushing', 'kleur-snit', 'kleur-brushing', 'kleur-snit-brushing', 'brushing']),
  (5, 'Je kiest één lichttechniek: mèches of balayage, volledig of deels.',
    array['mesches-volledig', 'mesches-deels', 'balayage-volledig', 'balayage-deels'])
) as v(sort_order, reason, service_ids)
where not exists (select 1 from public.service_rules);
