# Gedeeld door run.sh en backup.sh. Enkel voor een lokale Postgres.
case "${PGHOST:-localhost}" in
  localhost | 127.0.0.1 | /*) ;;
  *) echo "Geweigerd: PGHOST=${PGHOST} is geen lokale database."; exit 1 ;;
esac

# De vier oudste bestanden hebben dezelfde datum; hun volgorde ligt hier vast. De rest volgt op naam.
FIRST=(20261112_init_belise 20261112_whitelist_availability 20261112_whitelist_create_booking 20261112_admin_services_site_settings)
FILES=("${FIRST[@]/%/.sql}")
for path in supabase/migrations/*.sql; do
  name=$(basename "$path")
  [[ $name == 20261112_* ]] || FILES+=("$name")
done

sql() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }
# Verwijdert de opgegeven testdatabases en de testrollen.
clean() {
  local item
  for item in "$@"; do sql -d postgres -c "drop database if exists $item" 2>/dev/null; done
  for item in sb anon authenticated service_role; do sql -d postgres -c "drop role if exists $item" 2>/dev/null; done
}
# Rollen gelden voor de hele server, dus een tweede database hergebruikt ze.
create() {
  sql -d postgres -c "create database $1"
  if [[ $(sql -d postgres -tAc "select count(*) from pg_roles where rolname = 'sb'") == 0 ]]; then
    sql -d "$1" -f supabase/tests/stub.sql
  else
    grep -v '^create role' supabase/tests/stub.sql | sql -d "$1"
  fi
}
migrate() {
  local file
  for file in "${FILES[@]}"; do
    PGOPTIONS='-c role=sb -c client_min_messages=warning' sql -d "$1" -f "supabase/migrations/$file" >/dev/null
  done
}
