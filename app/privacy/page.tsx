import type { Metadata } from 'next';
import JsonLd from '@/components/JsonLd';
import { pageMetadata } from '@/lib/seo';
import { pageSchema } from '@/lib/structuredData';
import Link from 'next/link';
import LegalPage, { Fill, LegalSection } from '@/components/LegalPage';
import { SALON } from '@/lib/salon';

const TITLE = 'Privacyverklaring | Belise';
const DESCRIPTION =
  'Hoe Belise omgaat met je persoonsgegevens.';

const PATH = '/privacy';
const TYPE = 'WebPage';

export const metadata: Metadata = pageMetadata(PATH, TITLE, DESCRIPTION);

const legal = SALON.legal;
// Vercel zet VERCEL=1 tijdens de build. Zo noemt deze tekst altijd de host die de site echt toont.
const HOST = process.env.VERCEL ? 'Vercel' : 'Netlify';
// Botcontrole bij het inloggen staat enkel aan met een sitesleutel (zelfde regel als lib/captcha.ts).
const USES_TURNSTILE = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);
const isDraft = Object.values(legal).some((value) => value.startsWith('['));

export default function PrivacyPage() {
  return (
    <>
    <JsonLd data={pageSchema({ path: PATH, name: TITLE, description: DESCRIPTION, type: TYPE })} />
    <LegalPage
      eyebrow="Privacy"
      title="Privacyverklaring"
      lastUpdated={legal.lastUpdated}
      draft={isDraft}
    >
      <p className="mt-8 text-[15px] leading-relaxed text-primary/80">
        Belise gaat zorgvuldig om met je gegevens. Hieronder lees je welke gegevens we bewaren,
        waarom, hoe lang, en welke rechten je hebt. Deze verklaring volgt de Algemene Verordening
        Gegevensbescherming (AVG / GDPR).
      </p>

      <LegalSection title="1. Wie is verantwoordelijk?">
        <p>
          <Fill>{legal.ownerName}</Fill>, handelend onder de naam Belise (<Fill>{legal.legalForm}</Fill>
          ), {SALON.address.street}, {SALON.address.postalCity}, ondernemingsnummer{' '}
          <Fill>{legal.enterpriseNumber}</Fill>.
        </p>
        <p>
          Vragen over je gegevens? Mail naar <Fill>{legal.email}</Fill>.
        </p>
      </LegalSection>

      <LegalSection title="2. Welke gegevens en waarom?">
        <ul>
          <li>
            <strong className="font-medium text-primary">Account</strong>: naam, e-mailadres en,
            als je het invult, telefoonnummer. We bewaren ook wanneer je de voorwaarden aanvaardde. Nodig om je afspraken te beheren en je te contacteren over je afspraak
            (uitvoering van de overeenkomst, art. 6.1.b AVG).
          </li>
          <li>
            <strong className="font-medium text-primary">Afspraken</strong>: gekozen
            behandelingen, datum en uur, prijs, je opmerkingen en je verzoek om de behandeling binnen
            de herroepingstermijn uit te voeren (art. 6.1.b AVG). Zet geen gezondheidsinformatie in
            je opmerkingen; daarvoor dient het veld allergieën in je account.
          </li>
          <li>
            <strong className="font-medium text-primary">Afspraken zonder account</strong>: bel je of
            stuur je een bericht, dan noteert Belise je naam, telefoonnummer, eventueel je
            e-mailadres, de behandeling en je opmerkingen (art. 6.1.b AVG). Geef je een e-mailadres,
            dan krijg je dezelfde mails over je afspraak.
          </li>
          <li>
            <strong className="font-medium text-primary">Allergieën</strong>: enkel als je ze zelf
            invult. Dit zijn gezondheidsgegevens. We bewaren ze alleen met je uitdrukkelijke
            toestemming (art. 9.2.a AVG), om je behandeling veilig te laten verlopen. Je kunt die
            toestemming altijd intrekken via je account of per e-mail.
          </li>
          <li>
            <strong className="font-medium text-primary">Foto&apos;s</strong> die je bij een boeking
            uploadt (huidige situatie en inspiratie): om je behandeling voor te bereiden (art. 6.1.b
            AVG). Ze staan in een afgeschermde opslag en zijn enkel zichtbaar voor jou en Belise.
          </li>
          <li>
            <strong className="font-medium text-primary">Foto&apos;s van het resultaat</strong>
            {' '}(portfolio op de site en Instagram): enkel met je toestemming (art. 6.1.a AVG). We
            bewaren wanneer je ze gaf of introk. Je kunt ze altijd zelf intrekken bij Mijn gegevens
            in je account. Gekoppelde foto&apos;s gaan dan meteen uit het portfolio en Belise haalt
            ze ook van Instagram.
          </li>
          <li>
            <strong className="font-medium text-primary">Salonnotities</strong>: bijvoorbeeld je
            kleurformule of favoriete nageltint, zodat je volgende behandeling vlot verloopt
            (gerechtvaardigd belang, art. 6.1.f AVG). Je kunt deze notities opvragen.
          </li>
          <li>
            <strong className="font-medium text-primary">No-shows</strong>: hoe vaak je zonder
            verwittigen niet kwam, en of online boeken voor jou uitstaat. Zo beperkt Belise verloren
            uren (gerechtvaardigd belang, art. 6.1.f AVG). Belise beslist daar altijd zelf over,
            nooit een computer. Ben je het er niet mee eens, laat het dan weten.
          </li>
          <li>
            <strong className="font-medium text-primary">Berichten</strong>: wat je ons stuurt via
            e-mail, WhatsApp of Instagram, om je te antwoorden (art. 6.1.b of 6.1.f AVG).
          </li>
          <li>
            <strong className="font-medium text-primary">Technische gegevens</strong>: je IP-adres
            wordt kort verwerkt door onze hosting en beveiliging, om de site veilig en bereikbaar te
            houden (gerechtvaardigd belang, art. 6.1.f AVG).
          </li>
        </ul>
        <p>
          Zonder je naam en e-mailadres kun je niet online boeken. Al de rest is vrijwillig. We
          verkopen je gegevens nooit en gebruiken ze niet voor reclame van derden.
        </p>
      </LegalSection>

      <LegalSection title="3. Wie verwerkt je gegevens voor ons?">
        <ul>
          <li>
            <strong className="font-medium text-primary">Supabase</strong>: database, login en
            beveiligde foto-opslag. De gegevens staan op servers in de Europese Unie (Frankfurt).
          </li>
          <li>
            <strong className="font-medium text-primary">Resend</strong>: verstuurt de e-mails met
            je inlogcode en over je afspraak (aanvraag, bevestiging, annulering). Resend verwerkt
            daarvoor je naam, je e-mailadres en de gegevens van je afspraak (behandeling, datum, uur en
            prijs). Je allergieën, opmerkingen en foto&apos;s staan nooit in die mails.
          </li>
          <li>
            <strong className="font-medium text-primary">{HOST}</strong>: hosting van de
            website. {HOST} ziet je IP-adres en de pagina&apos;s die je
            opvraagt, maar niet je account-, afspraak- of gezondheidsgegevens: die gaan rechtstreeks
            van je browser naar Supabase.
          </li>
          {USES_TURNSTILE && (
            <li>
              <strong className="font-medium text-primary">Cloudflare Turnstile</strong>: controleert
              bij het inloggen of je geen robot bent, om misbruik en spam tegen te houden
              (gerechtvaardigd belang, art. 6.1.f AVG). Je browser maakt dan verbinding met
              Cloudflare, dat je IP-adres en technische gegevens van je browser ontvangt. Cloudflare
              gebruikt die gegevens ook zelf om de controle te verbeteren, volgens het{' '}
              <a
                href="https://www.cloudflare.com/turnstile-privacy-policy/"
                target="_blank"
                rel="noopener"
                className="text-accent-dark underline underline-offset-4"
              >
                eigen privacybeleid
              </a>
              .
            </li>
          )}
          <li>
            <strong className="font-medium text-primary">De ontwikkelaar van de website</strong>: kan
            bij technisch onderhoud gegevens zien, enkel in opdracht van Belise.
          </li>
          <li>
            <strong className="font-medium text-primary">WhatsApp, Instagram en Outlook</strong>:
            neem je zo contact op, dan verwerken Meta (WhatsApp en Instagram) of Microsoft (Outlook)
            je bericht ook volgens hun eigen privacybeleid. Meldingen over nieuwe afspraken en
            annuleringen komen ook in de mailbox van Belise bij Outlook toe.
          </li>
          <li>
            <strong className="font-medium text-primary">Google Maps</strong>: de kaart op de
            contactpagina laadt pas nadat je op &quot;Kaart tonen&quot; klikt. Vanaf dan maakt je
            browser verbinding met Google, dat je IP-adres en toestelgegevens kan verwerken volgens
            het eigen privacybeleid. Klik je niet, dan gaat er niets naar Google.
          </li>
        </ul>
        <p>
          Met Supabase, Resend{USES_TURNSTILE ? `, ${HOST} en Cloudflare` : ` en ${HOST}`} geldt een verwerkersovereenkomst (art. 28 AVG). Als gegevens buiten de
          Europese Economische Ruimte kunnen worden geraadpleegd, bijvoorbeeld voor technische
          ondersteuning, gebeurt dat bij Resend{USES_TURNSTILE ? `, ${HOST} en Cloudflare` : ` en ${HOST}`} op basis van het EU-VS Data Privacy
          Framework (art. 45 AVG) en bij Supabase op basis van de standaardcontractbepalingen van de
          Europese Commissie (art. 46 AVG).
        </p>
      </LegalSection>

      <LegalSection title="4. Hoe lang bewaren we je gegevens?">
        <ul>
          <li>Account en allergieën: tot je je account verwijdert of je toestemming intrekt.</li>
          <li>
            Foto&apos;s in het portfolio: tot je je toestemming intrekt; de foto gaat dan meteen
            offline.
          </li>
          <li>
            Afspraken, salonnotities en het aantal no-shows: tot 3 jaar na je laatste afspraak.
            Daarna wissen we je account met alle gegevens automatisch. Dat geldt ook voor afspraken
            zonder account.
          </li>
          <li>
            Foto&apos;s bij een boeking: 12 maanden na de afspraak. Daarna worden ze automatisch
            verwijderd.
          </li>
          <li>
            Back-ups van de database zijn versleuteld en bewaren we hoogstens 30 dagen. Wat je laat
            wissen, verdwijnt dus uiterlijk na 30 dagen ook uit de back-ups.
          </li>
          <li>Gegevens die we wettelijk moeten bewaren (bv. facturen): zolang de wet dat vraagt.</li>
        </ul>
      </LegalSection>

      <LegalSection title="5. Je rechten">
        <p>
          Je hebt recht op inzage, verbetering, verwijdering, beperking en overdraagbaarheid van je
          gegevens, en je kunt bezwaar maken tegen verwerking op basis van gerechtvaardigd belang.
          Gegeven toestemming kun je altijd intrekken, zonder dat dit de eerdere verwerking
          onrechtmatig maakt.
        </p>
        <p>
          Je kunt je account zelf verwijderen via{' '}
          <Link href="/account/mijn-afspraken" className="text-accent-dark underline underline-offset-4">
            Mijn afspraken
          </Link>
          , of vragen dat Belise al je gegevens wist. Verwijder je zelf je account, dan annuleren we
          je geplande afspraken en halen we gekoppelde foto&apos;s uit het portfolio. Van vroegere
          afspraken blijven enkel datum, behandeling en prijs over, zonder je naam. Voor de andere rechten mail je naar <Fill>{legal.email}</Fill>. We antwoorden binnen
          een maand.
        </p>
        <p>
          Ben je niet tevreden? Je kunt een klacht indienen bij de Gegevensbeschermingsautoriteit,
          Drukpersstraat 35, 1000 Brussel (www.gegevensbeschermingsautoriteit.be).
        </p>
      </LegalSection>

      <LegalSection title="6. Cookies en lokale opslag">
        <p>
          We gebruiken geen advertentie- of analysecookies. Je browser bewaart enkel wat nodig is om
          de site te laten werken. Daarvoor is geen toestemming nodig (art. 10/2 van de wet van 30
          juli 2018).
        </p>
        <ul>
          <li>
            Je login-sessie (naam begint met &quot;sb-&quot;): zodat je ingelogd blijft, tot je
            uitlogt of de sessie vervalt.
          </li>
          <li>
            Je gekozen behandelingen en je afspraak in opmaak: tot je het tabblad sluit. De afspraak
            in opmaak vervalt na een uur.
          </li>
          <li>
            De portfoliofoto die je als voorbeeld koos: tot je geboekt hebt. Na 2 uur gebruiken we
            die keuze niet meer.
          </li>
          <li>
            Het e-mailadres waarmee je aan het inloggen bent: tot je ingelogd bent of het tabblad
            sluit, en hoogstens een uur.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="7. Wijzigingen">
        <p>
          Als we deze verklaring aanpassen, zie je dat aan de datum bovenaan. Bij belangrijke
          wijzigingen laten we het je weten.
        </p>
      </LegalSection>
    </LegalPage>
    </>
  );
}
