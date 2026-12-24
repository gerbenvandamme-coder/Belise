-- AVG: volledig wissen en gezondheidsgegevens op één plek (24/12/2026)
--
-- 1. delete_own_account(): wie zijn account verwijdert, liet nog opmerkingen, fotopaden en een
--    nagelontwerp achter op zijn afspraken, een geplande afspraak die het uur bezet hield, en
--    foto's in het openbare portfolio zonder bewijs van toestemming. Nu blijft van een afspraak
--    enkel datum, uur, behandeling, prijs en status over (art. 5.1.c en 17 AVG).
-- 2. Zelfde opkuis voor afspraken van eerder verwijderde accounts.
-- 3. Allergieën uit de registratiegegevens van Supabase Auth halen. Ze stonden daar als kopie, die
--    de klant niet kon wissen (art. 7.3 en 9.2.a AVG). De site stuurt ze niet meer mee.
--    public.profiles.allergies blijft ongewijzigd: dat is de enige plek waar ze horen.
-- Herhaalbaar: opnieuw uitvoeren kan geen kwaad.

-- 1. Account wissen door de klant ---------------------------------------------------
create or replace function public.delete_own_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Je bent niet ingelogd.';
  end if;

  -- Geplande afspraken vrijgeven, zodat het uur opnieuw geboekt kan worden.
  update public.bookings
  set status = 'cancelled', cancelled_at = now(), cancelled_by = 'client'
  where client_id = v_uid
    and status in ('pending', 'confirmed')
    and (booking_date + start_time) > (now() at time zone 'Europe/Brussels');

  update public.bookings
  set client_notes = null,
      nail_design = null,
      reference_now_path = null,
      inspiration_path = null,
      photo_social_consent = false
  where client_id = v_uid;

  -- Met het account verdwijnt ook het bewijs van de fototoestemming: foto's gaan offline.
  -- De bestanden zelf kan enkel de salon verwijderen; de titel zegt haar dat.
  update public.portfolio_items
  set is_published = false, title = 'Te verwijderen: klant wiste account'
  where client_id = v_uid;

  delete from auth.users where id = v_uid;
end;
$$;

revoke execute on function public.delete_own_account() from public, anon;
grant execute on function public.delete_own_account() to authenticated;

-- 2. Afspraken van eerder verwijderde accounts ----------------------------------------
-- Een afspraak zonder account kan later ook een telefonische afspraak zijn, die de salon zelf
-- inplant (guest_name). Bestaat die kolom al, dan blijven zulke afspraken ongemoeid.
do $$
declare
  v_filter text := 'client_id is null';
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'bookings' and column_name = 'guest_name'
  ) then
    v_filter := v_filter || ' and guest_name is null';
  end if;

  execute 'update public.bookings
    set client_notes = null, nail_design = null, reference_now_path = null, inspiration_path = null,
        photo_social_consent = false
    where ' || v_filter;

  execute 'update public.bookings
    set status = ''cancelled'', cancelled_at = now(), cancelled_by = ''client''
    where ' || v_filter || '
      and status in (''pending'', ''confirmed'')
      and (booking_date + start_time) > (now() at time zone ''Europe/Brussels'')';
end;
$$;

-- 3. Kopieën van allergieën in Supabase Auth --------------------------------------------
update auth.users
set raw_user_meta_data = raw_user_meta_data - 'allergies' - 'allergy_consent_at'
where raw_user_meta_data ?| array['allergies', 'allergy_consent_at'];

do $$
begin
  -- Bestaat in elk Supabase-project, maar niet in de lokale testdatabase.
  if to_regclass('auth.identities') is not null then
    update auth.identities
    set identity_data = identity_data - 'allergies' - 'allergy_consent_at'
    where identity_data ?| array['allergies', 'allergy_consent_at'];
  end if;
end;
$$;
