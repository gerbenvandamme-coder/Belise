-- 10. Herroepingsrecht, herroepingsfunctie en misbruikbeperking (12/12/2026)
--
-- * Herroepingsfunctie (art. VI.61/2 WER): een klant kan een eigen toekomstige afspraak
--   herroepen of annuleren via client_cancel_booking(). Kosten zijn er nooit.
-- * Uitdrukkelijk verzoek om uitvoering binnen de herroepingstermijn wordt per boeking bewaard.
-- * Manuele blokkade voor online boeken (beslist door de salon).
-- * Hoogstens 2 toekomstige afspraken tegelijk per klant.
-- Herhaalbaar: opnieuw uitvoeren kan geen kwaad.

-- 1. Nieuwe kolommen
alter table public.bookings add column if not exists early_performance_consent_at timestamptz;
alter table public.bookings add column if not exists cancelled_at timestamptz;
alter table public.bookings add column if not exists cancelled_by text;
alter table public.bookings drop constraint if exists bookings_cancelled_by_chk;
alter table public.bookings add constraint bookings_cancelled_by_chk
  check (cancelled_by is null or cancelled_by in ('client', 'salon'));

alter table public.profiles add column if not exists online_booking_blocked boolean not null default false;

-- 2. Klanten mogen hun eigen blokkade niet opheffen.
create or replace function public.guard_profile_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.is_admin() then
    return new;
  end if;

  if new.id is distinct from old.id
    or new.role is distinct from old.role
    or new.internal_notes is distinct from old.internal_notes
    or new.hair_color_formula is distinct from old.hair_color_formula
    or new.nail_preferences is distinct from old.nail_preferences
    or new.no_show_count is distinct from old.no_show_count
    or new.photo_consent is distinct from old.photo_consent
    or new.photo_consent_at is distinct from old.photo_consent_at
    or new.online_booking_blocked is distinct from old.online_booking_blocked
    or new.terms_accepted_at is distinct from old.terms_accepted_at
    or new.created_at is distinct from old.created_at then
    raise exception 'Deze gegevens kun je niet zelf wijzigen.';
  end if;

  return new;
end;
$$;

create or replace view public.admin_profiles as
select * from public.profiles
where public.is_admin();

grant update (online_booking_blocked) on public.profiles to authenticated;
revoke all on public.admin_profiles from anon;
grant select on public.admin_profiles to authenticated;

-- 3. create_booking: blokkade, limiet en uitdrukkelijk verzoek.
drop function if exists public.create_booking(uuid, date, time, time, jsonb, numeric, text, text, text, boolean, jsonb);

create or replace function public.create_booking(
  p_booking_id uuid,
  p_booking_date date,
  p_start_time time,
  p_end_time time,
  p_treatments jsonb,
  p_total_price numeric,
  p_client_notes text,
  p_reference_now_path text,
  p_inspiration_path text,
  p_photo_social_consent boolean,
  p_nail_design jsonb default null,
  p_early_performance_consent boolean default false
)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_prefix text;
  v_item jsonb;
  v_service public.services;
  v_length text;
  v_price int;
  v_active int;
  v_processing int;
  v_label text;
  v_total_price numeric := 0;
  v_total_min int := 0;
  v_items jsonb := '[]'::jsonb;
  v_open_pending int;
  v_row public.bookings;
begin
  if v_uid is null then
    raise exception 'Je bent niet ingelogd.' using errcode = '42501';
  end if;

  -- Manuele blokkade door de salon (bv. na herhaalde no-shows).
  if exists (select 1 from public.profiles p where p.id = v_uid and p.online_booking_blocked) then
    raise exception 'ONLINE_BOOKING_BLOCKED'
      using errcode = 'P0001', hint = 'Neem contact op met de salon om een afspraak te maken.';
  end if;

  -- Uitdrukkelijk verzoek om uitvoering binnen de herroepingstermijn (art. VI.49, § 3, en VI.53, 1°, WER).
  if not coalesce(p_early_performance_consent, false) then
    raise exception 'Bevestig dat je behandeling binnen de herroepingstermijn mag plaatsvinden.'
      using errcode = '22023';
  end if;

  if p_booking_id is null or p_booking_date is null or p_start_time is null or p_end_time is null
     or p_start_time >= p_end_time then
    raise exception 'Ongeldig tijdslot.' using errcode = '22023';
  end if;

  if p_treatments is null or jsonb_typeof(p_treatments) <> 'array'
     or jsonb_array_length(p_treatments) = 0 or jsonb_array_length(p_treatments) > 6 then
    raise exception 'Kies minstens één behandeling.' using errcode = '22023';
  end if;

  if not public.is_valid_nail_design(p_nail_design) then
    raise exception 'Ongeldig nagelontwerp. Ontwerp het opnieuw in de designer.' using errcode = '22023';
  end if;

  -- Prijs en duur komen uit de tarieven van de salon, niet uit de browser.
  for v_item in select * from jsonb_array_elements(p_treatments) loop
    select * into v_service
    from public.services s
    where s.id = v_item ->> 'id' and s.is_active;

    if not found then
      raise exception 'Deze behandeling is niet (meer) beschikbaar.' using errcode = '22023';
    end if;

    if v_service.length_pricing is null then
      v_length := null;
      v_price := v_service.price_euro;
      v_active := v_service.active_duration_min;
      v_processing := v_service.processing_duration_min;
      v_label := v_service.title;
    else
      v_length := v_item ->> 'length';
      if v_length is null or v_length not in ('short', 'medium', 'long') then
        raise exception 'Kies een haarlengte voor %.', v_service.title using errcode = '22023';
      end if;
      v_price := (v_service.length_pricing -> v_length ->> 'price_euro')::int;
      v_active := (v_service.length_pricing -> v_length ->> 'active_duration_min')::int;
      v_processing := coalesce((v_service.length_pricing -> v_length ->> 'processing_duration_min')::int, 0);
      v_label := v_service.title || ' (' ||
        case v_length when 'short' then 'Kort' when 'medium' then 'Midden' else 'Lang' end || ')';
    end if;

    v_total_price := v_total_price + v_price;
    v_total_min := v_total_min + v_active + v_processing;
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'id', v_service.id,
      'title', v_service.title,
      'label', v_label,
      'length', v_length,
      'price_euro', v_price,
      'duration_min', v_active + v_processing
    ));
  end loop;

  if v_total_min not between 15 and 480 then
    raise exception 'Ongeldige duur.' using errcode = '22023';
  end if;

  if p_end_time <> p_start_time + make_interval(mins => v_total_min) then
    raise exception 'De duur van je afspraak is gewijzigd. Herlaad de pagina en kies opnieuw.'
      using errcode = '22023';
  end if;

  v_prefix := v_uid::text || '/' || p_booking_id::text || '/';
  if p_reference_now_path is not null and p_reference_now_path <> v_prefix || 'now.webp' then
    raise exception 'Ongeldig pad voor referentiefoto.' using errcode = '22023';
  end if;
  if p_inspiration_path is not null and p_inspiration_path <> v_prefix || 'inspiration.webp' then
    raise exception 'Ongeldig pad voor inspiratiefoto.' using errcode = '22023';
  end if;

  -- Hoogstens 2 toekomstige afspraken tegelijk per klant (tegen valse of massale boekingen).
  select count(*) into v_open_pending
  from public.bookings b
  where b.client_id = v_uid
    and b.status in ('pending', 'confirmed')
    and b.booking_date >= (now() at time zone 'Europe/Brussels')::date;

  if v_open_pending >= 2 then
    raise exception 'MAX_OPEN_BOOKINGS'
      using errcode = 'P0001', hint = 'Je hebt al 2 afspraken gepland. Na je volgende afspraak kun je opnieuw boeken.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_booking_date::text, 0));

  if not exists (
    select 1
    from public.get_available_slots(p_booking_date, v_total_min) as s
    where s.slot_time = p_start_time
  ) then
    raise exception 'SLOT_UNAVAILABLE' using errcode = 'P0001', hint = 'Kies een ander tijdslot.';
  end if;

  insert into public.bookings (
    id, client_id, treatments, booking_date, start_time, end_time, total_price,
    status, reference_now_path, inspiration_path, photo_social_consent, client_notes, nail_design,
    early_performance_consent_at
  )
  values (
    p_booking_id, v_uid, v_items, p_booking_date, p_start_time, p_end_time, v_total_price,
    'pending', p_reference_now_path, p_inspiration_path,
    coalesce(p_photo_social_consent, false),
    nullif(left(btrim(coalesce(p_client_notes, '')), 1000), ''),
    p_nail_design,
    now()
  )
  returning * into v_row;

  return v_row;
end;
$$;

revoke execute on function public.create_booking(uuid, date, time, time, jsonb, numeric, text, text, text, boolean, jsonb, boolean)
  from public, anon;
grant execute on function public.create_booking(uuid, date, time, time, jsonb, numeric, text, text, text, boolean, jsonb, boolean)
  to authenticated;

-- 4. Herroepingsfunctie: een klant herroept of annuleert een eigen toekomstige afspraak.
create or replace function public.client_cancel_booking(p_booking_id uuid)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.bookings;
begin
  if v_uid is null then
    raise exception 'Je bent niet ingelogd.' using errcode = '42501';
  end if;

  select * into v_row
  from public.bookings b
  where b.id = p_booking_id and b.client_id = v_uid
  for update;

  if not found then
    raise exception 'Deze afspraak bestaat niet.' using errcode = 'P0002';
  end if;

  if v_row.status = 'cancelled' then
    return v_row; -- al herroepen: zelfde antwoord, geen fout
  end if;

  if v_row.status not in ('pending', 'confirmed') then
    raise exception 'Deze afspraak kan niet meer geannuleerd worden.' using errcode = 'P0001';
  end if;

  if (v_row.booking_date + v_row.start_time) <= (now() at time zone 'Europe/Brussels') then
    raise exception 'Deze afspraak is al begonnen of voorbij.' using errcode = 'P0001';
  end if;

  update public.bookings
  set status = 'cancelled', cancelled_at = now(), cancelled_by = 'client'
  where id = v_row.id
  returning * into v_row;

  return v_row;
end;
$$;

revoke execute on function public.client_cancel_booking(uuid) from public, anon;
grant execute on function public.client_cancel_booking(uuid) to authenticated;
