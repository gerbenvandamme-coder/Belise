-- Eén fototoestemming die de klant zelf beheert (24/12/2026)
--
-- Vroeger waren er twee: een vinkje per boeking (enkel Instagram) en een schakelaar in het
-- klantenbestand. Nu telt enkel public.profiles.photo_consent, voor portfolio en Instagram samen.
--  1. De klant geeft of trekt ze zelf in (art. 7.3 AVG: intrekken is even eenvoudig als geven).
--     De server zet zelf de datum en wie het deed, als bewijs (art. 7.1 AVG).
--  2. Het vinkje bij het boeken zet de toestemming in het profiel. Een leeg vinkje trekt niets in.
--  3. Trekt een klant de toestemming in, dan gaan gekoppelde portfoliofoto's meteen offline (bestaande
--     trigger) en krijgt de salon in het beheerpaneel de vraag om Instagram na te kijken.
-- Oude vinkjes per boeking worden niet overgenomen: ze golden enkel voor Instagram, en intussen
-- ingetrokken toestemmingen zouden zo terugkomen. Bestaande portfoliofoto's en toestemmingen in
-- het klantenbestand blijven staan.
-- Draai dit NA 20261224_beveiliging_en_rechten.sql. Herhaalbaar.

alter table public.profiles add column if not exists photo_consent_by text;
alter table public.profiles add column if not exists photo_withdrawal_open boolean not null default false;

alter table public.profiles drop constraint if exists profiles_photo_consent_by_chk;
alter table public.profiles add constraint profiles_photo_consent_by_chk
  check (photo_consent_by in ('client', 'salon'));

comment on column public.profiles.photo_consent_at is
  'Laatste wijziging van de fototoestemming: gegeven als photo_consent waar is, anders ingetrokken.';
comment on column public.profiles.photo_withdrawal_open is
  'Klant trok de toestemming in en de salon moet Instagram nog nakijken.';

-- 1. Wie mag wat wijzigen -----------------------------------------------------------
-- Zelfde regels als in 20261224_beveiliging_en_rechten.sql, behalve voor photo_consent.

create or replace function public.guard_profile_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_maintenance boolean := auth.uid() is null and current_user not in ('anon', 'authenticated');
begin
  if not v_maintenance and not public.is_admin() then
    if new.id is distinct from old.id
      or new.role is distinct from old.role
      or new.email is distinct from old.email
      or new.internal_notes is distinct from old.internal_notes
      or new.hair_color_formula is distinct from old.hair_color_formula
      or new.nail_preferences is distinct from old.nail_preferences
      or new.no_show_count is distinct from old.no_show_count
      or new.photo_consent_at is distinct from old.photo_consent_at
      or new.photo_consent_by is distinct from old.photo_consent_by
      or new.photo_withdrawal_open is distinct from old.photo_withdrawal_open
      or new.online_booking_blocked is distinct from old.online_booking_blocked
      or new.terms_accepted_at is distinct from old.terms_accepted_at
      or new.created_at is distinct from old.created_at then
      raise exception 'Deze gegevens kun je niet zelf wijzigen.';
    end if;
  end if;

  if new.photo_consent is distinct from old.photo_consent then
    new.photo_consent_at := now();
    new.photo_consent_by := case when auth.uid() = new.id then 'client' else 'salon' end;
    -- Zet de salon de toestemming zelf uit, dan weet ze het al.
    new.photo_withdrawal_open := not new.photo_consent and auth.uid() = new.id;
  else
    -- Datum en bron horen bij een wijziging en zijn dus voor niemand los aan te passen.
    new.photo_consent_at := old.photo_consent_at;
    new.photo_consent_by := old.photo_consent_by;
  end if;

  return new;
end;
$$;

grant select (photo_consent, photo_consent_at) on public.profiles to authenticated;
grant update (photo_consent, photo_withdrawal_open) on public.profiles to authenticated;

-- Views opnieuw opbouwen, zodat de nieuwe kolommen erin zitten (nieuwe kolommen achteraan).
create or replace view public.client_own_profile
with (security_invoker = true) as
select
  id, role, full_name, email, phone, allergies, allergy_consent_at, terms_accepted_at, created_at,
  photo_consent, photo_consent_at
from public.profiles;

create or replace view public.admin_profiles as
select * from public.profiles
where public.is_admin();

revoke all on public.admin_profiles, public.client_own_profile from anon, authenticated;
grant select on public.admin_profiles, public.client_own_profile to authenticated;

-- 2. Vinkje bij het boeken ------------------------------------------------------------

create or replace function public.apply_booking_photo_consent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Enkel als de klant zelf boekt: niemand anders kan deze toestemming via een afspraak geven.
  if new.photo_social_consent and new.client_id = auth.uid() then
    update public.profiles set photo_consent = true
    where id = new.client_id and not photo_consent;
  end if;
  return new;
end;
$$;

drop trigger if exists bookings_photo_consent on public.bookings;
create trigger bookings_photo_consent
  after insert on public.bookings
  for each row execute function public.apply_booking_photo_consent();
