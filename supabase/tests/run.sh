#!/usr/bin/env bash
# Test de databaseregels op een lege, lokale Postgres. NOOIT tegen de echte database draaien:
# het script maakt en verwijdert databases en rollen.
#
#   PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres bash supabase/tests/run.sh
set -euo pipefail
cd "$(dirname "$0")/../.."

source supabase/tests/lib.sh
DB=belise_test

# 'ruim': oudere Supabase-projecten geven anon en authenticated standaard alle rechten op nieuwe tabellen.
# 'streng': nieuwere projecten doen dat niet. De regels moeten in beide gevallen kloppen.
for mode in ruim streng; do
  clean $DB
  create $DB
  if [[ $mode == ruim ]]; then
    sql -d $DB -c "set role sb; alter default privileges in schema public grant all on tables to anon, authenticated, service_role; alter default privileges in schema public grant all on functions to anon, authenticated, service_role;"
  fi
  migrate $DB
  sql -d $DB -f supabase/tests/rules.sql >/dev/null
  echo "ok: ${#FILES[@]} migraties, rechten '$mode'"
done

# Gelijktijdige aanvragen op verschillende dagen: hoogstens 2 mogen slagen.
for i in 1 2 3 4 5 6; do
  psql -X -q -d $DB >/dev/null 2>&1 <<SQL &
begin;
select tests.login('a');
select public.create_booking(gen_random_uuid(), current_date + 20 + $i, '10:00', '10:30', '[{"id":"manicure"}]', 0, null, null, null, false, null, true);
select pg_sleep(0.3);
commit;
SQL
done
wait
count=$(psql -X -qtA -d $DB -c "select count(*) from public.bookings where status = 'pending'")
[[ $count == 2 ]] || { echo "FOUT: $count gelijktijdige afspraken geslaagd in plaats van 2"; exit 1; }
echo "ok: limiet houdt stand bij gelijktijdige aanvragen"
clean $DB
