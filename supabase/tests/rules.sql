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
-- De tests boeken vanaf vandaag; zonder deze regel falen ze rond een feestdag.
update public.site_settings set value = 'false' where key = 'closed_on_holidays';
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

-- Salon plant zelf: inplannen, verplaatsen, uren blokkeren
begin;
select tests.login('a');
select tests.fails('select public.admin_create_booking(null, ''X'', null, null, current_date + 10, ''10:00'', null, ''[{"id":"manicure"}]'', null)', 'Enkel de salon%', 'klant plant niet namens de salon');
select tests.fails('select public.admin_free_slots(current_date + 10, 30)', 'Enkel de salon%', 'vrije uren van de salon enkel voor de salon');
select tests.fails('select public.erase_old_guests()', 'Enkel de salon%', 'klant wist geen gasten');
select tests.fails('select * from public.day_slots(current_date + 10, 30, null)', 'permission denied%', 'interne berekening is dicht');
select tests.ok((select count(*) from public.time_blocks) = 0, 'klant ziet geen blokkades');
select tests.fails('insert into public.time_blocks (specific_date, start_time, end_time) values (current_date, ''10:00'', ''11:00'')', '%row-level security%', 'klant blokkeert geen uren');
select tests.login('admin');
insert into public.time_blocks (specific_date, start_time, end_time, note) values (current_date + 10, '12:00', '13:00', 'privé');
insert into public.time_blocks (day_of_week, start_time, end_time) values (extract(dow from current_date + 11)::int, '09:00', '10:00');
select tests.fails('insert into public.time_blocks (start_time, end_time) values (''09:00'', ''10:00'')', '%time_blocks_when_chk%', 'blok heeft een dag nodig');
select tests.login('anon');
select tests.ok((select count(*) from public.get_available_slots(current_date + 10, 30) where slot_time > '11:30' and slot_time < '13:00') = 0, 'geblokkeerd uur is niet vrij');
select tests.ok((select count(*) from public.get_available_slots(current_date + 10, 30) where slot_time in ('11:30', '13:00')) = 2, 'vlak voor en na een blok blijft vrij');
select tests.ok((select min(slot_time) from public.get_available_slots(current_date + 11, 30)) = '10:00', 'wekelijks blok geldt');
select tests.fails('select * from public.time_blocks', 'permission denied%', 'blokkades dicht voor bezoekers');
select tests.login('a');
select tests.fails('select tests.book(gen_random_uuid(), current_date + 10, ''12:15'')', 'SLOT_UNAVAILABLE', 'klant boekt niet in een blok');
select tests.book('20000000-0000-0000-0000-000000000001', current_date + 10, '10:00');
select tests.login('admin');
select tests.fails('select public.admin_create_booking(null, ''Gast'', null, null, current_date + 10, ''10:15'', null, ''[{"id":"manicure"}]'', null)', 'SLOT_TAKEN', 'salon plant niet over een afspraak');
select tests.fails('select public.admin_create_booking(null, '' '', null, null, current_date + 10, ''12:00'', null, ''[{"id":"manicure"}]'', null)', 'Kies een klant%', 'gast heeft een naam nodig');
select tests.fails('select public.admin_create_booking(null, ''Gast'', null, null, current_date + 10, ''12:00'', null, ''[{"id":"brushing"}]'', null)', 'Kies een haarlengte%', 'haarlengte verplicht');
select tests.fails('select public.admin_create_booking(null, ''Gast'', null, null, current_date + 10, ''23:45'', null, ''[{"id":"manicure"}]'', null)', 'Ongeldige duur%', 'niet over middernacht');
create temp table gast on commit drop as select * from public.admin_create_booking(null, ' Gast ', '0470 00 00 00', 'Gast@Test.be', current_date + 10, '10:30', 45, '[{"id":"brushing","length":"long"}]', 'belde');
select tests.ok((select status = 'confirmed' and guest_name = 'Gast' and guest_email = 'gast@test.be' and end_time = '11:15' and total_price = 40 from gast), 'gast ingepland, aansluitend zonder buffer en met eigen duur');
select tests.ok(public.claim_booking_mail((select id from gast), 'confirmed'), 'bevestigingsmail voor gast');
select tests.ok(not public.claim_booking_mail('20000000-0000-0000-0000-000000000001', 'moved'), 'geen verplaatsmail voor een aanvraag');
select tests.fails(format('select public.admin_move_booking(%L, current_date + 10, ''09:45'', 30)', (select id from gast)), 'SLOT_TAKEN', 'niet verplaatsen over een afspraak');
select tests.ok((select count(*) from public.admin_free_slots(current_date + 10, 30, (select id from gast)) where slot_time = '10:45') = 1, 'eigen uur telt niet als bezet bij verplaatsen');
select tests.ok((public.admin_move_booking((select id from gast), current_date + 10, '10:45', 45)).start_time = '10:45', 'verplaatsen over het eigen uur');
select tests.ok(public.claim_booking_mail((select id from gast), 'moved'), 'verplaatsmail mag');
select public.mark_booking_mail_sent((select id from gast), 'moved');
select tests.ok(not public.claim_booking_mail((select id from gast), 'moved'), 'verplaatsmail maar één keer');
select public.admin_move_booking((select id from gast), current_date + 12, '10:00', 45);
select tests.ok(public.claim_booking_mail((select id from gast), 'moved'), 'nieuwe verplaatsing geeft een nieuwe mail');
select tests.ok((public.admin_move_booking('20000000-0000-0000-0000-000000000001', current_date + 13, '10:00', 30)).status = 'confirmed', 'verplaatsen bevestigt een aanvraag');
select tests.fails('update public.bookings set booking_date = current_date + 12, start_time = ''10:15'' , end_time = ''10:45'' where id = ''20000000-0000-0000-0000-000000000001''', 'SLOT_TAKEN', 'ook rechtstreeks geen overlap');
select tests.fails(format('select public.admin_erase_guest(%L)', (select id from gast)), 'GUEST_HAS_OPEN_BOOKING', 'geplande gast niet wissen');
select tests.fails('update public.bookings set guest_name = ''x'' where id = ''20000000-0000-0000-0000-000000000001''', '%bookings_guest_chk%', 'klant of gast, niet allebei');
update public.bookings set status = 'completed' where id = (select id from gast);
select tests.fails(format('select public.admin_move_booking(%L, current_date + 14, ''10:00'', 45)', (select id from gast)), 'BOOKING_CHANGED', 'afgeronde afspraak niet verplaatsen');
select tests.ok(public.erase_old_guests() = 0, 'recente gast blijft');
update public.bookings set booking_date = current_date - 1200 where id = (select id from gast);
select tests.ok(public.erase_old_guests() = 1, 'gast van meer dan 3 jaar geleden gewist');
select tests.ok((select num_nonnulls(guest_name, guest_phone, guest_email, client_notes) = 0 from public.bookings where id = (select id from gast)), 'niets van de gast over');
rollback;

-- Behandelingen beheren
begin;
select tests.login('anon');
select tests.ok((select count(*) from public.service_groups) = 6 and (select count(*) from public.service_rules) = 5, 'uitleg en regels leesbaar');
select tests.fails('insert into public.service_rules (reason, service_ids) values (''x'', ''{a,b}'')', 'permission denied%', 'bezoeker wijzigt geen regels');
select tests.login('a');
select tests.fails('insert into public.service_rules (reason, service_ids) values (''x'', ''{a,b}'')', '%row-level security%', 'klant wijzigt geen regels');
select tests.fails('select public.admin_reorder_services(''{manicure}'')', 'Enkel de salon%', 'klant wijzigt geen volgorde');
select tests.fails('select public.admin_save_service_group(''nails'', ''Gelnagels'', ''X'', '''', null)', 'Enkel de salon%', 'klant wijzigt geen groep');
select tests.login('admin');
select public.admin_reorder_services('{manicure,snit}');
select tests.ok((select sort_order from public.services where id = 'snit') = 2, 'volgorde bewaard');
select tests.fails('select public.admin_save_service_group(''nails'', ''Gelnagels'', ''Manicure & Verwijderen'', '''', null)', 'GROUP_EXISTS', 'geen twee groepen samenvoegen per ongeluk');
select public.admin_save_service_group('nails', 'Gelnagels', 'Gel', 'Nieuw', '{tip}');
select tests.ok((select group_name from public.services where id = 'gelnagels-nieuwe-set') = 'Gel', 'groepsnaam past behandelingen aan');
select tests.ok((select count(*) from public.service_groups where name in ('Gel', 'Gelnagels')) = 1, 'oude groepsnaam weg');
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

-- Boekvenster en feestdagen
select tests.ok((select array_agg(d::date order by d) from generate_series('2027-01-01'::timestamp, '2027-12-31', '1 day') d where public.is_belgian_holiday(d::date))
  = array['2027-01-01','2027-03-29','2027-05-01','2027-05-06','2027-05-17','2027-07-21','2027-08-15','2027-11-01','2027-11-11','2027-12-25']::date[], 'feestdagen van 2027');
begin;
select tests.login('a');
select tests.ok(public.is_bookable_date(current_date + 50) and not public.is_bookable_date(current_date + 60), 'standaard 56 dagen vooruit');
select tests.ok(not public.is_bookable_date(current_date - 2), 'geen dag in het verleden');
select tests.fails('select tests.book(gen_random_uuid(), current_date + 60, ''10:00'')', 'SLOT_UNAVAILABLE', 'niet boeken voorbij het venster');
select tests.fails('insert into public.site_settings (key, value) values (''x'', ''y'')', '%row-level security%', 'klant wijzigt geen instellingen');
select tests.login('admin');
update public.site_settings set value = 'veel' where key = 'booking_days_ahead';
select tests.ok(not public.is_bookable_date(current_date + 60), 'onleesbare instelling geeft geen onbeperkt venster');
update public.site_settings set value = '400' where key = 'booking_days_ahead';
update public.site_settings set value = 'true' where key = 'closed_on_holidays';
create temp table feestdag on commit drop as select d::date as dag from generate_series(current_date + 1, current_date + 370, interval '1 day') d where to_char(d, 'MM-DD') = '05-01';
select tests.ok(not public.is_bookable_date((select dag from feestdag)), 'feestdag is dicht');
insert into public.date_overrides (specific_date, is_available, start_time, end_time) select dag, true, '10:00', '12:00' from feestdag;
select tests.ok((select count(*) from public.get_available_slots((select dag from feestdag), 60)) = 5, 'salon kan een feestdag openzetten');
rollback;

-- Tweestapsverificatie
begin;
insert into auth.mfa_factors (user_id, status) values (tests.id('admin'), 'unverified');
select tests.login('admin');
select tests.ok(public.is_admin(), 'zonder afgeronde tweede stap blijft de beheerder binnen');
reset role;
update auth.mfa_factors set status = 'verified';
select tests.login('admin');
select tests.ok(not public.is_admin(), 'na instellen volstaat de eerste stap niet meer');
select tests.ok((select count(*) from public.admin_profiles) = 0, 'geen klantgegevens zonder tweede stap');
select set_config('request.jwt.claim.aal', 'aal2', true);
select tests.ok(public.is_admin(), 'met de code is de beheerder binnen');
select tests.login('a');
select tests.ok(not public.is_admin(), 'aal2 maakt een klant geen beheerder');
rollback;

-- Dagelijkse controle: telt, wist niets
begin;
insert into public.bookings (id, client_id, treatments, booking_date, start_time, end_time, total_price, status, reference_now_path)
  values ('20000000-0000-0000-0000-000000000001', tests.id('b'), '[]', current_date - 500, '10:00', '11:00', 0, 'completed', 'oud.webp');
update public.profiles set created_at = now() - interval '4 years' where id in (tests.id('a'), tests.id('b'));
insert into storage.objects (bucket_id, name, created_at) values
  ('booking-references', 'oud.webp', now() - interval '500 days'), ('booking-references', 'los.webp', now() - interval '3 days'), ('booking-references', 'nieuw.webp', now());
select tests.ok(public.report_retention() @> '{"photos_due":1,"orphan_photos":1,"clients_due":1}', 'telling klopt');
select tests.ok((select count(*) from storage.objects) = 3 and (select count(*) from public.profiles) = 3, 'de telling wist niets');
select tests.login('a');
select tests.ok((select count(*) from public.system_log) = 0, 'klant ziet het logboek niet');
select tests.fails('select public.report_retention()', 'permission denied%', 'klant start de telling niet');
select tests.login('admin');
select tests.ok((select count(*) from public.system_log) = 1, 'beheerder ziet het logboek');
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
