#!/usr/bin/env bash
# Zet alle migraties in de juiste volgorde in één bestand, voor de SQL Editor van een NIEUW project.
#
#   bash supabase/bundel.sh > installatie.sql
#
# Alles draait in één transactie: gaat er iets mis, dan verandert er niets. In een project dat al
# in gebruik is weigert het bestand, want oudere migraties zetten oudere regels terug.
set -euo pipefail
cd "$(dirname "$0")/.."
source supabase/tests/lib.sh

echo "begin;"
echo "do \$\$ begin if to_regclass('public.profiles') is not null then raise exception 'Dit project is al geïnstalleerd.'; end if; end \$\$;"
for file in "${FILES[@]}"; do
  printf '\n-- ===== %s =====\n' "$file"
  cat "supabase/migrations/$file"
  echo
done
echo "commit;"
