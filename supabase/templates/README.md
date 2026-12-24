# E-mailtemplates voor Supabase Auth

Plakken in Supabase → Authentication → Emails → Templates. Dat kan pas nadat custom SMTP
(Resend) aanstaat; zonder eigen SMTP laat Supabase de teksten niet aanpassen.

| Template in Supabase | Onderwerp | Bestand |
|---|---|---|
| Confirm signup | Je code voor Belise | `confirm-signup.html` |
| Magic Link | Je inlogcode voor Belise | `magic-link.html` |

`{{ .Token }}` laten staan: Supabase vult daar de code in. Zet er geen `{{ .ConfirmationURL }}` bij.
Sommige mailprogramma's openen links vooraf, en dan is ook de code meteen opgebruikt.
