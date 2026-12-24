#!/usr/bin/env bash
# Maakt één versleuteld back-upbestand van de database.
#
#   SUPABASE_DB_URL=... BACKUP_PASSPHRASE=... bash scripts/backup/backup.sh map/
#
# Inhoud: alles in 'public' (klanten, afspraken, instellingen) en de accounts in 'auth'.
# Niet inbegrepen: foto's in Storage en gekoppelde authenticator-apps.
# Back-ups ouder dan 30 dagen in dezelfde map worden verwijderd, zoals in de privacyverklaring.
set -euo pipefail
: "${SUPABASE_DB_URL:?ontbreekt}" "${BACKUP_PASSPHRASE:?ontbreekt}"
if ((${#BACKUP_PASSPHRASE} < 20)); then
  echo "BACKUP_PASSPHRASE moet minstens 20 tekens hebben." >&2
  exit 1
fi

out="$(mkdir -p "${1:?geef een map op}" && cd "$1" && pwd)/belise-$(date -u +%Y%m%d-%H%M).tar.gpg"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
umask 077

pg_dump "$SUPABASE_DB_URL" -Fc --no-owner --schema=public -f "$work/public.dump"
pg_dump "$SUPABASE_DB_URL" -Fc --no-owner --data-only \
  --table=auth.users --table=auth.identities -f "$work/auth.dump"

tar -C "$work" -cf - public.dump auth.dump |
  gpg --batch --yes --quiet --symmetric --cipher-algo AES256 --pinentry-mode loopback \
    --passphrase-fd 3 -o "$out" 3<<<"$BACKUP_PASSPHRASE"

# Terug openen: een back-up die niet opengaat, is geen back-up.
mkdir "$work/check"
gpg --batch --quiet --decrypt --pinentry-mode loopback --passphrase-fd 3 "$out" \
  3<<<"$BACKUP_PASSPHRASE" | tar -C "$work/check" -xf -
for table in profiles bookings services; do
  pg_restore --list "$work/check/public.dump" | grep -q "TABLE DATA public $table " ||
    { echo "Tabel $table ontbreekt in de back-up." >&2; exit 1; }
done
pg_restore --list "$work/check/auth.dump" | grep -q 'TABLE DATA auth users ' ||
  { echo "De accounts ontbreken in de back-up." >&2; exit 1; }
psql "$SUPABASE_DB_URL" -X -q -v ON_ERROR_STOP=1 -c "insert into public.system_log (kind) values ('backup')"
find "$(dirname "$out")" -maxdepth 1 -name 'belise-*.tar.gpg' -mtime +30 -delete
echo "$out"
