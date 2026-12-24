-- Controleert wie wat mag. Elke fout stopt het script. Zie run.sh.
create schema tests;
grant usage on schema tests to anon, authenticated;

-- a = klant, b = andere klant, admin = de salon
create function tests.id(who text) returns uuid language sql immutable as $$
  select ('00000000-0000-0000-0000-0000000000' || case who when 'a' then '0a' when 'b' then '0b' else 'ad' end)::uuid
$$;
-- Meldt aan binnen de huidige transactie, zoals de API dat doet.
create function tests.login(who text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', case when who = 'anon' then '' else tests.id(who)::text end, true);
  perform set_config('role', case when who = 'anon' then 'anon' else 'authenticated' end, true);
end $$;
create function tests.ok(cond boolean, label text) returns void language plpgsql as $$
begin if cond is not true then raise exception 'FOUT: %', label; end if; end $$;
-- Verwacht dat een opdracht faalt met een melding die op het patroon lijkt.
create function tests.fails(command text, pattern text, label text) returns void language plpgsql as $$
begin
  begin execute command;
  exception when others then
    if sqlerrm like pattern then return; end if;
    raise exception 'FOUT: % (andere melding: %)', label, sqlerrm;
  end;
  raise exception 'FOUT: % (de opdracht slaagde)', label;
end $$;
create function tests.book(id uuid, day date, at time) returns text language sql as $$
  select status from public.create_booking(id, day, at, at + interval '30 minutes',
    '[{"id":"manicure"}]', 0, null, null, null, false, null, true)
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  (tests.id('a'), 'a@test', '{"full_name":"Anna","terms_accepted_at":"2026-01-01"}'),
  (tests.id('b'), 'b@test', '{"full_name":"Bea","terms_accepted_at":"2026-01-01"}'),
  (tests.id('admin'), 'admin@test', '{"full_name":"Salon","role":"admin","terms_accepted_at":"2026-01-01"}');
select tests.ok(not exists (select 1 from public.profiles where role = 'admin'), 'registratie geeft nooit de adminrol');
update public.profiles set role = 'admin' where id = tests.id('admin'); -- zoals in de SQL Editor
insert into public.weekly_availability (day_of_week, is_active) select g, true from generate_series(0, 6) g;
insert into public.portfolio_items (category_id, image_path, is_published) values ('nails', 'x.webp', true), ('nails', 'y.webp', false);

-- Bezoeker zonder account
begin;
select tests.login('anon');
select tests.ok((select count(id) from public.portfolio_items) = 1, 'bezoeker ziet enkel gepubliceerde foto''s');
select tests.fails('select client_id from public.portfolio_items', 'permission denied%', 'client_id verborgen voor bezoekers');
select tests.fails('select note from public.date_overrides', 'permission denied%', 'notities dicht voor bezoekers');
select tests.ok((select count(specific_date) from public.date_overrides where is_available) = 0, 'sluitingsdagen leesbaar voor bezoekers');
select tests.fails('select * from public.profiles', 'permission denied%', 'profielen dicht voor bezoekers');
select tests.fails('select * from public.bookings', 'permission denied%', 'afspraken dicht voor bezoekers');
rollback;

-- Klant
begin;
select tests.login('a');
select tests.ok((select count(id) from public.profiles) = 1, 'klant ziet enkel het eigen profiel');
select tests.ok((select count(*) from public.admin_profiles) = 0, 'admin_profiles leeg voor klant');
select tests.ok((select count(id) from public.portfolio_items) = 1, 'klant ziet geen verborgen foto''s');
select tests.fails('select internal_notes from public.profiles', 'permission denied%', 'salonnotities verborgen');
select tests.fails('update public.profiles set role = ''admin'' where id = auth.uid()', 'Deze gegevens%', 'klant wordt geen admin');
select tests.fails('update public.profiles set email = ''x@y'' where id = auth.uid()', 'Deze gegevens%', 'contactmail vast');
select tests.fails('insert into public.admin_profiles (id, full_name, email, terms_accepted_at) values (auth.uid(), ''x'', ''x'', now())', 'permission denied%', 'view is alleen-lezen');
select tests.fails(format('select public.admin_delete_client(%L)', tests.id('b')), 'Enkel de salon%', 'klant wist geen andere klant');
select tests.fails('insert into public.services (id, category_id, title, price_euro, active_duration_min) values (''x'', ''nails'', ''x'', 0, 15)', '%row-level security%', 'klant wijzigt geen tarieven');
select tests.fails('insert into public.bookings (client_id, treatments, booking_date, start_time, end_time, total_price) values (auth.uid(), ''[]'', current_date, ''10:00'', ''11:00'', 0)', '%row-level security%', 'boeken enkel via create_booking');
insert into storage.objects (bucket_id, name) values ('booking-references', tests.id('a') || '/10000000-0000-0000-0000-000000000001/now.webp');
select tests.fails(format('insert into storage.objects (bucket_id, name) values (''booking-references'', %L)', tests.id('b') || '/10000000-0000-0000-0000-000000000001/now.webp'), '%row-level security%', 'geen upload in andermans map');
select tests.fails(format('insert into storage.objects (bucket_id, name) values (''booking-references'', %L)', tests.id('a') || '/film.mp4'), '%row-level security%', 'enkel vaste bestandsnamen');
rollback;

-- Boeken, herroepen, mails en opnieuw activeren
begin;
select tests.login('a');
select tests.ok(tests.book('10000000-0000-0000-0000-000000000001', current_date + 10, '10:00') = 'pending', 'klant kan boeken');
select tests.ok(public.claim_booking_mail('10000000-0000-0000-0000-000000000001', 'requested'), 'ontvangstmail mag');
select tests.ok(not public.claim_booking_mail('10000000-0000-0000-0000-000000000001', 'client_cancelled'), 'geen annuleringsmail zonder annulering');
select public.client_cancel_booking('10000000-0000-0000-0000-000000000001');
select tests.ok(public.claim_booking_mail('10000000-0000-0000-0000-000000000001', 'client_cancelled'), 'annuleringsmail mag');
select public.mark_booking_mail_sent('10000000-0000-0000-0000-000000000001', 'client_cancelled');
select tests.ok(not public.claim_booking_mail('10000000-0000-0000-0000-000000000001', 'client_cancelled'), 'annuleringsmail maar één keer');
select tests.login('b');
select tests.ok((select count(*) from public.bookings) = 0, 'klant ziet geen afspraken van een ander');
select tests.fails('select public.client_cancel_booking(''10000000-0000-0000-0000-000000000001'')', 'Deze afspraak bestaat niet%', 'klant annuleert niet voor een ander');
select tests.ok(tests.book('10000000-0000-0000-0000-000000000002', current_date + 10, '10:00') = 'pending', 'vrijgekomen uur is boekbaar');
select tests.login('a');
select tests.fails('select tests.book(''10000000-0000-0000-0000-000000000003'', current_date + 10, ''10:15'')', 'SLOT_UNAVAILABLE', 'geen overlap bij boeken');
select tests.login('admin');
select tests.fails('update public.bookings set status = ''confirmed'' where id = ''10000000-0000-0000-0000-000000000001''', 'SLOT_TAKEN', 'geen dubbele afspraak bij opnieuw bevestigen');
update public.bookings set status = 'no_show' where id = '10000000-0000-0000-0000-000000000002';
select tests.ok((select no_show_count from public.admin_profiles where id = tests.id('b')) = 1, 'no-show telt mee');
update public.bookings set status = 'confirmed' where id = '10000000-0000-0000-0000-000000000001';
select tests.ok((select count(*) from public.portfolio_items) = 2, 'admin ziet ook verborgen foto''s');
rollback;

-- Limieten
begin;
select tests.login('a');
select tests.book(gen_random_uuid(), current_date + 1, '10:00'), tests.book(gen_random_uuid(), current_date + 2, '10:00');
select tests.fails('select tests.book(gen_random_uuid(), current_date + 3, ''10:00'')', 'MAX_OPEN_BOOKINGS', 'hoogstens 2 open afspraken');
rollback;
begin;
select tests.login('a');
do $$ declare v uuid; begin
  for i in 1..6 loop
    v := gen_random_uuid();
    perform tests.book(v, current_date + i, '10:00');
    perform public.client_cancel_booking(v);
  end loop;
end $$;
select tests.fails('select tests.book(gen_random_uuid(), current_date + 9, ''10:00'')', 'Je hebt vandaag al veel%', 'daglimiet op aanvragen');
rollback;

-- Account wissen: uur komt vrij en er blijft niets persoonlijks op de afspraak staan
begin;
select tests.login('a');
select tests.book('10000000-0000-0000-0000-000000000009', current_date + 5, '10:00');
select public.delete_own_account();
select tests.login('b');
select tests.ok(tests.book(gen_random_uuid(), current_date + 5, '10:00') = 'pending', 'uur is vrij na wissen van account');
select tests.login('admin');
select tests.ok((select status = 'cancelled' and client_id is null and client_notes is null from public.bookings where id = '10000000-0000-0000-0000-000000000009'), 'afspraak van gewist account is geannuleerd en leeg');
rollback;

-- Fototoestemming
begin;
select tests.login('a');
select tests.fails('update public.profiles set photo_consent_at = now() where id = auth.uid()', '%', 'klant kiest de datum niet');
select tests.fails('update public.profiles set photo_withdrawal_open = true where id = auth.uid()', 'Deze gegevens%', 'melding aan de salon is niet van de klant');
update public.profiles set photo_consent = true where id = tests.id('b');
select public.create_booking('10000000-0000-0000-0000-000000000009'::uuid, current_date + 10, '10:00', '10:30', '[{"id":"manicure"}]', 0, null, null, null, true, null, true);
select tests.ok((select photo_consent and photo_consent_at is not null from public.client_own_profile), 'vinkje bij boeken geeft toestemming');
select tests.login('admin');
select tests.ok((select photo_consent_by = 'client' from public.admin_profiles where id = tests.id('a')), 'bron is de klant');
select tests.ok((select not photo_consent from public.admin_profiles where id = tests.id('b')), 'geen toestemming voor een ander');
insert into public.portfolio_items (category_id, image_path, is_published, client_id) values ('nails', 'a.webp', true, tests.id('a'));
select tests.login('a');
select tests.ok(tests.book('10000000-0000-0000-0000-000000000008', current_date + 11, '10:00') = 'pending', 'boeken zonder vinkje');
select tests.ok((select photo_consent from public.client_own_profile), 'leeg vinkje trekt niets in');
update public.profiles set photo_consent = false where id = auth.uid();
select tests.login('admin');
select tests.ok((select not is_published from public.portfolio_items where image_path = 'a.webp'), 'intrekken haalt de foto offline');
select tests.ok((select photo_withdrawal_open and photo_consent_at is not null from public.admin_profiles where id = tests.id('a')), 'salon krijgt een melding');
update public.profiles set photo_withdrawal_open = false where id = tests.id('a');
select tests.ok((select not photo_withdrawal_open from public.admin_profiles where id = tests.id('a')), 'salon vinkt de melding af');
update public.profiles set photo_consent = true where id = tests.id('b');
select tests.ok((select photo_consent_by = 'salon' from public.admin_profiles where id = tests.id('b')), 'bron is de salon');
update public.profiles set photo_consent = false where id = tests.id('b');
select tests.ok((select not photo_withdrawal_open from public.admin_profiles where id = tests.id('b')), 'geen melding als de salon het zelf uitzet');
rollback;
