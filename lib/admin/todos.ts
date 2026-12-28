/**
 * To-dolijst in het beheerpaneel. De inhoud staat hier in de code; welke taken afgevinkt zijn,
 * staat in public.site_settings onder de sleutel 'admin_todo_done' (lijst van ids).
 * Nieuwe taak: voeg een item toe met een unieke id. Ids nooit hergebruiken.
 */

export type TodoOwner = 'eigenares' | 'ontwikkelaar' | 'samen';

export type TodoItem = {
  id: string;
  title: string;
  owner: TodoOwner;
  /** 1 = eerst doen, 2 = belangrijk, 3 = later. */
  priority: 1 | 2 | 3;
  why: string;
  /** Concrete stappen of vragen. */
  steps: readonly string[];
  /** Waar het in de site terechtkomt of waar je het regelt. */
  where?: string;
};

export type TodoGroup = { id: string; title: string; intro: string; items: readonly TodoItem[] };

export const TODO_SETTING_KEY = 'admin_todo_done';

export const OWNER_LABEL: Record<TodoOwner, string> = {
  eigenares: 'Eigenares',
  ontwikkelaar: 'Ontwikkelaar',
  samen: 'Samen',
};

export const TODO_GROUPS: readonly TodoGroup[] = [
  {
    id: 'livegang',
    title: 'Technische livegang',
    intro:
      'Zonder deze stappen werken inloggen, boeken en dit beheerpaneel niet. Dit regelt de ontwikkelaar; de eigenares hoeft enkel toegang te geven.',
    items: [
      {
        id: 'supabase-project',
        title: 'Supabase-project aanmaken in de EU, op naam van de salon',
        owner: 'samen',
        priority: 1,
        why: 'De database met klantgegevens hoort bij de salon. Wie het Supabase-account heeft, kan alle gegevens zien; daarom op naam van de salon, met de ontwikkelaar als uitgenodigd lid.',
        steps: [
          'Eigenares maakt een account op supabase.com met het e-mailadres van de salon.',
          'Nieuw project: regio "Central EU (Frankfurt)", sterk databasewachtwoord bewaren in een wachtwoordbeheerder.',
          'Ontwikkelaar uitnodigen via Organization → Team (rol Developer).',
        ],
        where: 'supabase.com',
      },
      {
        id: 'migraties',
        title: 'Databasestructuur installeren (17 migraties)',
        owner: 'ontwikkelaar',
        priority: 1,
        why: 'Maakt de tabellen, beveiligingsregels en opslagmappen aan.',
        steps: [
          'Nieuw project: maak met supabase/bundel.sh één bestand van alle migraties en voer dat één keer uit in de SQL Editor. Dan mag je de rest van deze lijst overslaan.',
          'Bestaand project: enkel de nieuwe bestanden uit supabase/migrations/ uitvoeren, in deze volgorde:',
          '1 init_belise · 2 whitelist_availability · 3 whitelist_create_booking · 4 admin_services_site_settings',
          '5 harden_bookings · 6 nail_design_and_massage · 7 portfolio_and_messages · 8 portfolio_frames · 9 klantbeheer_en_site · 10 herroeping_en_limieten · 11 boekingsmails · 12 avg_wissen_en_allergie · 13 beveiliging_en_rechten · 14 fototoestemming · 15 boekvenster_en_tweestaps · 16 dagelijkse_opruiming · 17 salon_plant_zelf',
          'Voer elk bestand één keer uit. Nummer 4 later opnieuw uitvoeren zet verwijderde behandelingen terug; nummer 5, 6, 10, 13 of 15 zet oudere regels terug.',
        ],
        where: 'Supabase → SQL Editor',
      },
      {
        id: 'netlify-site',
        title: 'Netlify-site op naam van de salon',
        owner: 'samen',
        priority: 1,
        why: 'De hosting (gratis Netlify-plan, commercieel gebruik toegestaan) hoort bij de salon. Het gratis plan heeft maar één gebruiker; de ontwikkelaar beheert die login via een gedeelde kluis in een wachtwoordmanager.',
        steps: [
          'Account op netlify.com met het e-mailadres van de salon, met tweestapsverificatie (2FA).',
          'Add new project → Import from Git → GitHub → repository Belise (publiek laten: het gratis plan aanvaardt bij een private repository enkel commits van het accountlid zelf).',
          'Build-instellingen komen uit netlify.toml; niets aanpassen.',
          'Site-naam: belise (adres wordt dan https://belise.netlify.app).',
          'Na de eerste geslaagde deploy: "Make public" kiezen. Nieuwe Netlify-projecten zijn standaard niet publiek zichtbaar.',
          'Gratis plan: 300 credits per maand en 15 per productie-deploy. Zijn ze op, dan gaat de site offline tot de volgende maand. Bundel wijzigingen dus voor ze naar main gaan.',
        ],
        where: 'netlify.com',
      },
      {
        id: 'netlify-keys',
        title: 'Supabase-sleutels in Netlify zetten',
        owner: 'ontwikkelaar',
        priority: 1,
        why: 'De website weet anders niet met welke database ze moet praten.',
        steps: [
          'Supabase → Project Settings → API: kopieer de Project URL en de "anon public" key.',
          'Netlify → Project configuration → Environment variables: NEXT_PUBLIC_SUPABASE_URL en NEXT_PUBLIC_SUPABASE_ANON_KEY.',
          'Nooit de service_role-sleutel in Netlify zetten.',
          'Daarna opnieuw deployen (Deploys → Trigger deploy).',
        ],
        where: 'Netlify → Environment variables',
      },
      {
        id: 'resend-smtp',
        title: 'E-mails versturen via Resend (eigen SMTP)',
        owner: 'ontwikkelaar',
        priority: 1,
        why: 'Zonder eigen mailserver stuurt Supabase de inlogcode enkel naar teamleden: klanten kunnen zich dan niet registreren.',
        steps: [
          'Account op resend.com (gratis plan) met het e-mailadres van de salon.',
          'Domains → domein toevoegen, regio eu-west-1; de DNS-records (SPF, DKIM) die Resend toont in de DNS-zone bij OVHcloud zetten en laten verifiëren.',
          'API Keys → sleutel met enkel "Sending access" aanmaken.',
          'Supabase → Authentication → Emails → SMTP Settings → Enable custom SMTP: host smtp.resend.com, poort 465, gebruiker resend, wachtwoord = de API-sleutel, afzender no-reply@ het domein, naam Belise.',
          'Supabase → Authentication → Emails → Templates: Nederlandse teksten uit supabase/templates/ plakken.',
        ],
        where: 'resend.com + Supabase → Authentication → Emails',
      },
      {
        id: 'botcontrole',
        title: 'Bots weren bij het inloggen (Cloudflare Turnstile)',
        owner: 'ontwikkelaar',
        priority: 1,
        why: 'Anders kan een bot duizenden inlogcodes laten versturen en raken de gratis mails op.',
        steps: [
          'Gratis account op cloudflare.com → Turnstile → Add widget, type Managed, met het adres van de site.',
          'Zet eerst de site key bij de hosting als NEXT_PUBLIC_TURNSTILE_SITE_KEY en deploy opnieuw.',
          'Zet daarna pas de secret key in Supabase → Authentication → Attack Protection → Captcha. Andersom kan niemand inloggen.',
        ],
        where: 'cloudflare.com + hosting + Supabase',
      },
      {
        id: 'backups',
        title: 'Wekelijkse back-up instellen',
        owner: 'ontwikkelaar',
        priority: 1,
        why: 'Het gratis plan van Supabase maakt geen back-ups.',
        steps: [
          'Volg scripts/backup/README.md, op een computer met versleutelde schijf.',
          'Bewaar de back-upzin in de wachtwoordbeheerder. Zonder die zin is geen enkele back-up te openen.',
          'Controleer in het beheer, onderaan bij Website, dat de back-up gelopen heeft.',
        ],
        where: 'Eigen computer',
      },
      {
        id: 'edge-herroeping',
        title: 'Automatische mails uitrollen (2 Edge Functions)',
        owner: 'ontwikkelaar',
        priority: 1,
        why: 'Klanten krijgen een mail bij boeken, bevestigen en annuleren; de salon krijgt een melding bij een aanvraag of herroeping. De bevestiging op een duurzame drager is verplicht (art. VI.46 en VI.61/2 WER).',
        steps: [
          'Supabase → Edge Functions → Secrets: RESEND_API_KEY, MAIL_FROM ("Belise <no-reply@belisebeauty.be>"), SALON_NOTIFY_EMAIL en SITE_URL (https://www.belisebeauty.be).',
          'Functies notify-booking en notify-cancellation uitrollen (code in supabase/functions/). Opnieuw uitrollen na elke wijziging in die mappen.',
          'Testen: als testklant boeken, als beheerder bevestigen, als testklant herroepen; telkens de mails nakijken.',
        ],
        where: 'Supabase → Edge Functions',
      },
      {
        id: 'auth-urls-netlify',
        title: 'Inloglinks juist instellen',
        owner: 'ontwikkelaar',
        priority: 1,
        why: 'De inloglink in de mail moet terugleiden naar de site, en Supabase stuurt enkel door naar adressen die je zelf goedkeurt.',
        steps: [
          'Supabase → Authentication → URL Configuration.',
          'Site URL: https://www.belisebeauty.be (of zolang er geen domein is: https://belise.netlify.app).',
          'Redirect URLs: https://www.belisebeauty.be/auth/callback en https://belise.netlify.app/auth/callback.',
        ],
        where: 'Supabase → Authentication',
      },
      {
        id: 'admin-rol',
        title: 'Eigenares beheerder maken',
        owner: 'samen',
        priority: 1,
        why: 'Pas dan opent dit beheerpaneel voor haar.',
        steps: [
          'Eigenares registreert zich via /account met haar eigen e-mailadres.',
          "Ontwikkelaar voert in de SQL Editor uit: update public.profiles set role = 'admin' where id = (select id from auth.users where email = 'HAAR-EMAIL');",
          'Eigenares logt uit en opnieuw in; /admin opent.',
          'Stel meteen inloggen in twee stappen in, onderaan bij Website, met twee toestellen.',
          'Beide toestellen kwijt? Supabase → Authentication → Users → de beheerder → MFA-factoren verwijderen. Daarna volstaat de gewone login tot er opnieuw een toestel gekoppeld is.',
        ],
      },
      {
        id: 'domein-netlify',
        title: 'Domein belisebeauty.be registreren en koppelen',
        owner: 'samen',
        priority: 1,
        why: 'Eerst doen: zonder domein kan Resend geen inlogcodes en afspraakmails naar klanten sturen. belise.be is al van een ander bedrijf.',
        steps: [
          'Eigenares registreert belisebeauty.be bij OVHcloud, op naam van de zaak, met automatische verlenging.',
          'Netlify → Domain management → Add a domain: www.belisebeauty.be als hoofddomein, belisebeauty.be stuurt door.',
          'OVHcloud → Domeinnamen → DNS-zone: www als CNAME naar belise.netlify.app. en het kale domein als A-record naar 75.2.60.5. Verwijder eerst de records die OVHcloud daar standaard zet voor www en het kale domein (ook AAAA). Neem altijd de waarden over die Netlify toont. Het HTTPS-certificaat volgt automatisch.',
          'In Netlify NEXT_PUBLIC_SITE_URL = https://www.belisebeauty.be zetten, opnieuw deployen en de Supabase-URL’s (taak hierboven) aanpassen.',
        ],
      },
      {
        id: 'verwerkers-check',
        title: 'Verwerkers en doorgifte buiten de EU',
        owner: 'ontwikkelaar',
        priority: 2,
        why: 'Netlify en Resend zijn Amerikaanse bedrijven; de privacyverklaring moet dat correct vermelden.',
        steps: [
          'Netlify, Resend en Supabase: verwerkersovereenkomst (DPA) bewaren als pdf.',
          'Nakijken dat ze op de lijst van het EU-VS Data Privacy Framework staan (dataprivacyframework.gov).',
        ],
      },
      {
        id: 'testronde',
        title: 'Volledige testronde',
        owner: 'samen',
        priority: 1,
        why: 'Elke stap één keer echt doorlopen voor klanten de site gebruiken.',
        steps: [
          'Beschikbaarheid: een dag openzetten.',
          'Als klant: account maken met een gewoon e-mailadres (test de Resend-mail), afspraak boeken, foto toevoegen.',
                    'Portfoliofoto opladen met tags en bekijken op /portfolio.',
          'Account verwijderen testen met een testaccount.',
        ],
      },
    ],
  },
  {
    id: 'inhoud',
    title: 'Inhoud van de site',
    intro:
      'Teksten en gegevens die enkel jij kunt aanleveren. Schrijf ze gewoon in je eigen woorden (een notitie of spraakbericht is genoeg); de ontwikkelaar zet ze op de site.',
    items: [
      {
        id: 'uitleg-behandelingen',
        title: 'Korte uitleg per behandeling',
        owner: 'eigenares',
        priority: 1,
        why: 'Op /behandelingen staat nu een algemene concepttekst per groep en per behandeling (in het infovenster). Lees ze na en zet ze in jouw woorden: in het beheer onder Behandelingen & prijzen, via "Uitleg en tips" bij een groep en "Aanpassen" bij een behandeling.',
        steps: [
          'Gelnagels: wat is het, hoe lang houdt het, wanneer bijwerken?',
          'Manicure & verwijderen: wat zit er in een manicure?',
          'Ontharing: welke wax gebruik je, hoe lang blijft het glad, nazorg?',
          'Snit & kleuring / mèches / balayage: verschil tussen mèches en balayage, wat is "deels"?',
          'Brushing: wat bepaalt kort/midden/lang?',
          'Massages: naam, prijs en duur toevoegen in tab Behandelingen & prijzen; de categorie verschijnt dan vanzelf.',
        ],
        where: 'Pagina Behandelingen',
      },
      {
        id: 'over',
        title: 'Je eigen verhaal voor de Over-pagina',
        owner: 'eigenares',
        priority: 1,
        why: 'Klanten (en Google) willen weten wie er achter de zaak zit. Dit maakt de grootste indruk van alle teksten.',
        steps: [
          'Je naam zoals die op de site mag staan.',
          'Hoe ben je begonnen en sinds wanneer werk je als schoonheidsspecialiste / nagelstyliste / kapster?',
          'Welke opleidingen of certificaten heb je (school, cursussen, merken)?',
          'Waar sta je voor: wat moet een klant voelen als ze buitengaat?',
          'Met welke producten of merken werk je, en waarom?',
          'Twee à vier foto’s van de salon (inkom, werkplek, detail).',
        ],
        where: 'Pagina Over',
      },
      {
        id: 'werkuren',
        title: 'Werkdagen en tijdvakken',
        owner: 'eigenares',
        priority: 2,
        why: 'Ook "enkel op afspraak" kan Google tonen als je de gewone werkdagen noemt.',
        steps: [
          'Op welke dagen werk je meestal (bv. di–za)?',
          'Ongeveer tussen welke uren?',
          'Vaste sluitingsperiodes (vakantie)?',
        ],
        where: 'Footer, Contact, Google',
      },
      {
        id: 'prijzen-nakijken',
        title: 'Prijzen en duurtijden nakijken',
        owner: 'eigenares',
        priority: 2,
        why: 'De agenda plant op basis van de duur; een te korte duur geeft overboekingen.',
        steps: [
          'Tab "Behandelingen & prijzen": elke behandeling nalopen op prijs en duur.',
        ],
        where: 'Tab Behandelingen & prijzen',
      },
      {
        id: 'portfolio',
        title: 'Portfolio vullen',
        owner: 'eigenares',
        priority: 2,
        why: 'Echte resultaten overtuigen meer dan tekst.',
        steps: [
          'Per categorie minstens 6 foto’s opladen in tab Portfolio, met een titel en tags (bv. french, chroom, nude).',
          'Uitgeknipte PNG’s komen zonder kader het mooist uit; het kader stel je per categorie in.',
          'Enkel foto’s waarvoor de klant toestemming gaf (zie juridisch).',
        ],
        where: 'Tab Portfolio',
      },
      {
        id: 'fotos',
        title: 'Betere foto’s',
        owner: 'eigenares',
        priority: 3,
        why: 'De hoofdfoto is klein (337 px breed) en wordt wat zacht op grote schermen.',
        steps: [
          'Originele hoofdfoto in volle resolutie bezorgen.',
          'Foto voor de categorie Massage zodra die er is.',
        ],
      },
    ],
  },
  {
    id: 'zichtbaarheid',
    title: 'Gevonden worden (Google en AI)',
    intro:
      'De technische basis staat (robots.txt, sitemap, llms.txt, gestructureerde gegevens). Dit zijn de stappen die daarbovenop het verschil maken.',
    items: [
      {
        id: 'google-profiel',
        title: 'Google-bedrijfsprofiel aan de site koppelen',
        owner: 'eigenares',
        priority: 1,
        why: 'Bepaalt of je verschijnt bij "nagelsalon Opwijk" in Google Maps en in AI-antwoorden.',
        steps: [
          'Het profiel bestaat al. Categorie nakijken: Nagelsalon (+ Schoonheidssalon, Kapper).',
          'Adres exact zoals op de site: Nanovestraat 71 A, 1745 Opwijk.',
          'De website en openingsuren ontbreken nog op het profiel: website-link en boekingslink (/booking) invullen, foto’s toevoegen.',
        ],
        where: 'business.google.com',
      },
      {
        id: 'reviews',
        title: 'Echte reviews verzamelen',
        owner: 'eigenares',
        priority: 2,
        why: 'Reviews wegen zwaar voor lokale zoekresultaten. Enkel echte klanten vragen; niets zelf schrijven of laten schrijven.',
        steps: [
          'Na een afspraak de reviewlink van het Google-profiel delen (bv. via WhatsApp).',
          'Reageer kort en vriendelijk op elke review.',
        ],
      },
      {
        id: 'instagram-link',
        title: 'Website in je Instagram-bio',
        owner: 'eigenares',
        priority: 2,
        why: 'Verbindt je Instagram met de site; zoekmachines zien dan dat ze bij elkaar horen.',
        steps: ['Instagram → profiel bewerken → link: de website (of rechtstreeks /booking).'],
      },
      {
        id: 'gidsen',
        title: 'Een paar korte gidsartikelen',
        owner: 'samen',
        priority: 3,
        why: 'AI-assistenten verwijzen graag naar duidelijke uitleg van een vakvrouw.',
        steps: [
          'Onderwerpen kiezen, bv. "Voorbereiden op een waxbeurt", "Balayage of mèches?".',
          'Eigenares vertelt de inhoud, ontwikkelaar maakt er een pagina van.',
        ],
      },
    ],
  },
  {
    id: 'juridisch',
    title: 'Juridisch en privacy',
    intro: 'De voorwaarden en privacyverklaring zijn volledig ingevuld. Dit staat nog open.',
    items: [
      {
        id: 'verwerker',
        title: 'Afspraken met de ontwikkelaar (verwerkersovereenkomst)',
        owner: 'samen',
        priority: 2,
        why: 'De ontwikkelaar kan bij technisch werk klantgegevens zien. De AVG vraagt dan een schriftelijke overeenkomst (art. 28).',
        steps: [
          'Ontwikkelaar bezorgt een korte verwerkersovereenkomst.',
          'Later: aparte rol "support" met enkel toegang tot website-inhoud, en tijdelijke toegang tot klantgegevens die de eigenares zelf aan- en uitzet.',
        ],
      },
    ],
  },
  {
    id: 'later',
    title: 'Later uitbreiden',
    intro: 'Bewust uitgesteld. Pas aan beginnen als de basis goed loopt.',
    items: [
      {
        id: 'inwerktijd',
        title: 'Slimme planning met inwerktijd (fase 5)',
        owner: 'ontwikkelaar',
        priority: 3,
        why: 'Tijdens de inwerktijd van bv. kleuring kan een korte behandeling ingepland worden.',
        steps: ['Pas na een paar weken echte boekingen.'],
      },
    ],
  },
];
