#!/usr/bin/env bash
# Maakt een back-up van een lokale testdatabase en zet die terug in een lege. Zie run.sh.
set -euo pipefail
cd "$(dirname "$0")/../.."
source supabase/tests/lib.sh

A=belise_bron B=belise_doel
url() { echo "postgresql:///$1"; }
export BACKUP_PASSPHRASE='enkel-voor-deze-test-0000'
clean "$A" "$B"
out=$(mktemp -d)
trap 'rm -rf "$out"; clean "$A" "$B"' EXIT

for db in "$A" "$B"; do create "$db"; migrate "$db"; done
sql -d "$A" <<'SQL'
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test', '{"full_name":"Anna","terms_accepted_at":"2026-01-01"}');
insert into public.bookings (client_id, treatments, booking_date, start_time, end_time, total_price)
  values ('00000000-0000-0000-0000-00000000000a', '[]', current_date + 1, '10:00', '11:00', 20);
update public.services set price_euro = 999 where id = 'manicure';
SQL

touch -d '40 days ago' "$out/belise-oud.tar.gpg"
SUPABASE_DB_URL=$(url "$A") bash scripts/backup/backup.sh "$out" >/dev/null
[[ ! -e "$out/belise-oud.tar.gpg" ]] || { echo "FOUT: oude back-up niet verwijderd"; exit 1; }
[[ $(sql -d "$A" -tAc "select count(*) from public.system_log where kind = 'backup'") == 1 ]] || { echo "FOUT: back-up niet gemeld"; exit 1; }
file=("$out"/*.gpg)
if grep -q 'a@test' "${file[0]}"; then echo 'FOUT: back-up is leesbaar zonder sleutel'; exit 1; fi

TARGET_DB_URL=$(url "$B") bash scripts/backup/restore.sh "${file[0]}"
check="select (select count(*) from auth.users) || '/' || (select full_name from public.profiles) || '/' ||
  (select count(*) from public.bookings) || '/' || (select price_euro from public.services where id = 'manicure')"
result=$(sql -d "$B" -tAc "$check")
[[ $result == '1/Anna/1/999' ]] || { echo "FOUT: teruggezet is $result"; exit 1; }
if TARGET_DB_URL=$(url "$B") bash scripts/backup/restore.sh "${file[0]}" 2>/dev/null; then
  echo 'FOUT: terugzetten over bestaande accounts is niet geweigerd'; exit 1
fi
echo 'ok: back-up teruggezet in een leeg project'
