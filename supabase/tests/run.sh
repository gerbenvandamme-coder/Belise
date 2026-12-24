#!/usr/bin/env bash
# Test de databaseregels op een lege, lokale Postgres. NOOIT tegen de echte database draaien:
# het script maakt en verwijdert databases en rollen.
#
#   PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres bash supabase/tests/run.sh
set -euo pipefail
cd "$(dirname "$0")/.."

case "${PGHOST:-localhost}" in
  localhost | 127.0.0.1 | /*) ;;
  *) echo "Geweigerd: PGHOST=${PGHOST} is geen lokale database."; exit 1 ;;
esac

DB=belise_test
# De vier oudste bestanden hebben dezelfde datum; hun volgorde ligt hier vast. De rest volgt op naam.
FIRST=(20261112_init_belise 20261112_whitelist_availability 20261112_whitelist_create_booking 20261112_admin_services_site_settings)
FILES=("${FIRST[@]/%/.sql}")
for path in migrations/*.sql; do
  name=$(basename "$path")
  [[ $name == 20261112_* ]] || FILES+=("$name")
done

sql() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }
clean() {
  sql -d postgres -c "drop database if exists $DB" 2>/dev/null
  for role in sb anon authenticated service_role; do sql -d postgres -c "drop role if exists $role" 2>/dev/null; done
}

# 'ruim': oudere Supabase-projecten geven anon en authenticated standaard alle rechten op nieuwe tabellen.
# 'streng': nieuwere projecten doen dat niet. De regels moeten in beide gevallen kloppen.
for mode in ruim streng; do
  clean
  sql -d postgres -c "create database $DB"
  sql -d $DB -f tests/stub.sql
  if [[ $mode == ruim ]]; then
    sql -d $DB -c "set role sb; alter default privileges in schema public grant all on tables to anon, authenticated, service_role; alter default privileges in schema public grant all on functions to anon, authenticated, service_role;"
  fi
  for file in "${FILES[@]}"; do
    PGOPTIONS='-c role=sb -c client_min_messages=warning' sql -d $DB -f "migrations/$file" >/dev/null
  done
  sql -d $DB -f tests/rules.sql >/dev/null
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
clean
