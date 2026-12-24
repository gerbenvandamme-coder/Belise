# Back-up van de database

Het gratis plan van Supabase maakt geen back-ups. `backup.sh` maakt er één op je eigen computer,
versleuteld met AES-256. Doe dit wekelijks; back-ups ouder dan 30 dagen verwijdert het script zelf.

Bewust niet via GitHub Actions: de back-up bevat allergieën, en GitHub sluit voor gratis
persoonlijke accounts geen verwerkersovereenkomst (art. 28 AVG).

## Eenmalig instellen

1. Gebruik een computer met een versleutelde schijf (FileVault of BitLocker).
2. Installeer de PostgreSQL 17-programma's en GnuPG. Mac: `brew install postgresql@17 gnupg`.
   Windows: installeer beide en voer de opdrachten uit in Git Bash.
3. Kies een zin van minstens 20 tekens en bewaar die in je wachtwoordbeheerder.
   **Zonder die zin is geen enkele back-up nog te openen.**

## Back-up maken

`SUPABASE_DB_URL` vind je bij Supabase → Connect → Session pooler, met het databasewachtwoord ingevuld.

```bash
SUPABASE_DB_URL='...' BACKUP_PASSPHRASE='...' bash scripts/backup/backup.sh ~/belise-backups
```

Onderaan bij Website in het beheer staat wanneer de laatste back-up liep.

## Terugzetten

1. Maak een nieuw Supabase-project en voer alle migraties uit.
2. Voer uit met de gekozen back-up:

   ```bash
   TARGET_DB_URL='...' BACKUP_PASSPHRASE='...' bash scripts/backup/restore.sh belise-....tar.gpg
   ```

3. Zet de adressen en sleutels van het nieuwe project bij de hosting en rol de Edge Functions uit.

Klanten loggen gewoon opnieuw in met een code. Foto's in Storage en gekoppelde authenticator-apps
zitten er niet in: beheerders koppelen hun app opnieuw.
