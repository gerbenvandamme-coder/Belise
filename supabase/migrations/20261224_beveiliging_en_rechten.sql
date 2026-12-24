-- 12. Beveiliging en rechten (24/12/2026)
--
-- Geen nieuwe tabellen of kolommen; enkel rechten, regels en triggers.
--  1. Portfolio zichtbaar voor niet-ingelogde bezoekers.
--  2. Beheerder instellen via de SQL Editor werkt; klanten wijzigen hun contactmail niet buiten de login om.
--  3. Views zijn alleen-lezen, ook in oudere Supabase-projecten met ruime standaardrechten.
--  4. Limiet op afspraken klopt ook bij gelijktijdige aanvragen, plus een daglimiet.
--  5. Een geannuleerde afspraak kan niet opnieuw actief worden als het uur intussen bezet is.
--  6. Mails na een herroeping worden geteld, zoals de andere boekingsmails.
--  7. Opslag: maximumgrootte, enkel afbeeldingen en vaste bestandsnamen.
--  8. Interne notities bij sluitingsdagen niet leesbaar zonder account.
-- Draai dit NA 20261222_boekingsmails.sql. Herhaalbaar.

-- 1. Portfolio ------------------------------------------------------------------
-- De oude policy riep is_admin() op voor iedereen, maar anon mag die functie niet uitvoeren.
-- Daardoor kreeg elke bezoeker zonder account een fout en bleef het portfolio leeg.

drop policy if exists "portfolio: iedereen leest gepubliceerde" on public.portfolio_items;
create policy "portfolio: iedereen leest gepubliceerde"
  on public.portfolio_items for select to anon, authenticated
  using (is_published);
-- Beheerders zien ook verborgen foto's via de bestaande policy "portfolio: admin beheert".

-- Bezoekers hoeven niet te weten bij welke klant een foto hoort (client_id).
revoke select on public.portfolio_items from anon;
grant select (id, category_id, image_path, title, tags, sort_order, is_published, has_transparency, created_at)
  on public.portfolio_items to anon;

-- 2. Profielen ------------------------------------------------------------------

create or replace function public.guard_profile_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- SQL Editor of onderhoud: geen ingelogde gebruiker en geen API-rol.
  -- Hiermee wordt de eigenares beheerder gemaakt.
  if auth.uid() is null and current_user not in ('anon', 'authenticated') then
    return new;
  end if;

  if public.is_admin() then
    return new;
  end if;

  if new.id is distinct from old.id
    or new.role is distinct from old.role
    or new.email is distinct from old.email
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

-- 3. Views alleen-lezen ----------------------------------------------------------

revoke all on public.admin_profiles, public.client_own_profile from anon, authenticated;
grant select on public.admin_profiles, public.client_own_profile to authenticated;

-- 4. Limieten per klant -----------------------------------------------------------
-- create_booking telt vóór het slot per dag. Aanvragen voor verschillende dagen die tegelijk
-- binnenkomen, slaagden daardoor allemaal. Deze trigger telt opnieuw, onder een slot per klant.

create or replace function public.limit_client_bookings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.client_id is null or auth.uid() is null or public.is_admin() then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('client:' || new.client_id::text, 0));

  if (
    select count(*) from public.bookings b
    where b.client_id = new.client_id
      and b.status in ('pending', 'confirmed')
      and b.booking_date >= (now() at time zone 'Europe/Brussels')::date
  ) >= 2 then
    raise exception 'MAX_OPEN_BOOKINGS'
      using errcode = 'P0001', hint = 'Je hebt al 2 afspraken gepland. Na je volgende afspraak kun je opnieuw boeken.';
  end if;

  -- Boeken en meteen annuleren in een lus stuurt telkens mails naar de salon.
  if (
    select count(*) from public.bookings b
    where b.client_id = new.client_id and b.created_at > now() - interval '24 hours'
  ) >= 6 then
    raise exception 'Je hebt vandaag al veel aanvragen gedaan. Probeer morgen opnieuw of stuur de salon een bericht.'
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

drop trigger if exists bookings_limit_client on public.bookings;
create trigger bookings_limit_client
  before insert on public.bookings
  for each row execute function public.limit_client_bookings();

-- 5. Geen dubbele afspraak bij opnieuw activeren ------------------------------------
-- Zonder buffer: de salon mag bewust afspraken dicht op elkaar zetten, maar niet over elkaar.

create or replace function public.guard_booking_reactivation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status not in ('pending', 'confirmed') or old.status in ('pending', 'confirmed') then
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
      using errcode = 'P0001', hint = 'Op dit uur staat intussen een andere afspraak.';
  end if;

  return new;
end;
$$;

drop trigger if exists bookings_guard_reactivation on public.bookings;
create trigger bookings_guard_reactivation
  before update of status on public.bookings
  for each row execute function public.guard_booking_reactivation();

-- 6. Mails na een herroeping ---------------------------------------------------------

alter table public.booking_mails drop constraint if exists booking_mails_kind_check;
alter table public.booking_mails add constraint booking_mails_kind_check
  check (kind in ('requested', 'confirmed', 'salon_cancelled', 'client_cancelled'));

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

-- 7. Opslag -----------------------------------------------------------------------
-- De site verkleint foto's in de browser, maar wie de API rechtstreeks aanspreekt, omzeilt dat.

update storage.buckets
set file_size_limit = 10 * 1024 * 1024,
    allowed_mime_types = array['image/webp', 'image/jpeg', 'image/png']
where id in ('booking-references', 'portfolio');

drop policy if exists "booking-references: klant uploadt in eigen map" on storage.objects;
create policy "booking-references: klant uploadt in eigen map"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'booking-references'
    and (storage.foldername(name))[1] = auth.uid()::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/(now|inspiration)\.webp$'
  );

-- 8. Notities bij sluitingsdagen ------------------------------------------------------
-- Bezoekers hebben enkel de datum en de uren nodig. Ingelogde klanten kunnen de notitie via de API
-- nog lezen: kolomrechten maken geen verschil tussen klant en beheerder. Zet er niets privé in.

revoke select on public.date_overrides from anon;
grant select (id, specific_date, is_available, start_time, end_time) on public.date_overrides to anon;
