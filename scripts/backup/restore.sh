#!/usr/bin/env bash
# Zet een back-up terug in een NIEUW, leeg Supabase-project waarin alle migraties al draaiden.
#
#   TARGET_DB_URL=... BACKUP_PASSPHRASE=... bash scripts/backup/restore.sh belise-....tar.gpg
#
# Weigert een project waar al accounts in staan, zodat het nooit echte gegevens overschrijft.
set -euo pipefail
: "${TARGET_DB_URL:?ontbreekt}" "${BACKUP_PASSPHRASE:?ontbreekt}"
file=${1:?geef het back-upbestand op}

accounts=$(psql "$TARGET_DB_URL" -X -qtAc 'select count(*) from auth.users')
if [[ $accounts != 0 ]]; then
  echo "Geweigerd: dit project heeft al $accounts account(s)." >&2
  exit 1
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
gpg --batch --quiet --decrypt --pinentry-mode loopback --passphrase-fd 3 "$file" \
  3<<<"$BACKUP_PASSPHRASE" | tar -C "$work" -xf -

# De migraties zetten al een prijslijst en instellingen klaar; die van de back-up komen in de plaats.
# 'replica' schakelt triggers uit, zodat accounts geen tweede profiel krijgen.
{
  echo 'set session_replication_role = replica;'
  echo "do \$\$ declare t text; begin
    for t in select format('%I.%I', schemaname, tablename) from pg_tables where schemaname = 'public'
    loop execute 'truncate ' || t || ' cascade'; end loop; end \$\$;"
  pg_restore --data-only --no-owner -f - "$work/auth.dump"
  pg_restore --data-only --no-owner -f - "$work/public.dump"
} | psql "$TARGET_DB_URL" -X -q -v ON_ERROR_STOP=1 --single-transaction >/dev/null

psql "$TARGET_DB_URL" -X -qtAc "select 'Teruggezet: ' || (select count(*) from auth.users) || ' accounts, '
  || (select count(*) from public.bookings) || ' afspraken, ' || (select count(*) from public.services) || ' behandelingen.'"
