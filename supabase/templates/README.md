# E-mailtemplates voor Supabase Auth

Plakken in Supabase → Authentication → Emails → Templates. Dat kan pas nadat custom SMTP
(Resend) aanstaat; zonder eigen SMTP laat Supabase de teksten niet aanpassen.

| Template in Supabase | Onderwerp | Bestand |
|---|---|---|
| Confirm signup | Bevestig je e-mailadres bij Belise | `confirm-signup.html` |
| Magic Link | Je inloglink voor Belise | `magic-link.html` |

`{{ .ConfirmationURL }}` laten staan: Supabase vult daar de persoonlijke link in.
