# Back-up van de database

`.github/workflows/backup.yml` maakt elke nacht een versleutelde back-up en bewaart die 30 dagen bij
GitHub Actions. Het gratis plan van Supabase maakt zelf geen back-ups.

## Eenmalig instellen

GitHub → Settings → Secrets and variables → Actions → New repository secret:

- `SUPABASE_DB_URL`: Supabase → Connect → **Session pooler**, met het databasewachtwoord ingevuld.
  Niet "Direct connection": die werkt enkel via IPv6 en dat heeft GitHub niet.
- `BACKUP_PASSPHRASE`: een zelfgekozen zin van minstens 20 tekens. Bewaar die in je
  wachtwoordbeheerder. **Zonder die zin is geen enkele back-up nog te openen.**

Start daarna één keer met de hand: Actions → Back-up → Run workflow. De repository moet privé zijn;
anders weigert de taak, omdat iedereen de bestanden dan kan downloaden.

## Terugzetten

1. Maak een nieuw Supabase-project en voer alle migraties uit.
2. Download de back-up: Actions → Back-up → de gekozen dag → Artifacts, en pak de zip uit.
3. Voer uit (met `psql`, `pg_restore` 17 en `gpg` op je toestel):

   ```bash
   TARGET_DB_URL='...' BACKUP_PASSPHRASE='...' bash scripts/backup/restore.sh belise-....tar.gpg
   ```

4. Zet de adressen en sleutels van het nieuwe project bij de hosting en rol de Edge Functions uit.

Klanten loggen gewoon opnieuw in met een code. Foto's in Storage en gekoppelde authenticator-apps
zitten er niet in: beheerders koppelen hun app opnieuw.
