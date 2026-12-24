import type { Metadata } from 'next';
import JsonLd from '@/components/JsonLd';
import { pageMetadata } from '@/lib/seo';
import { pageSchema } from '@/lib/structuredData';
import Link from 'next/link';
import LegalPage, { Fill, LegalSection } from '@/components/LegalPage';
import { SALON } from '@/lib/salon';

const TITLE = 'Algemene voorwaarden | Belise';
const DESCRIPTION =
  'De voorwaarden voor afspraken bij Belise.';

const PATH = '/algemene-voorwaarden';
const TYPE = 'WebPage';

export const metadata: Metadata = pageMetadata(PATH, TITLE, DESCRIPTION);

const legal = SALON.legal;
// Beslist op 22/12/2026. Beide termijnen zijn een verzoek, geen voorwaarde: annuleren blijft altijd gratis.
// Wijzig je ze, pas dan ook supabase/functions/notify-booking/index.ts aan.
const CANCELLATION_TERM = '24 uur';
const COMPLAINT_TERM = '7 dagen';
const isDraft = Object.values(legal).some((value) => value.startsWith('['));

export default function TermsPage() {
  return (
    <>
    <JsonLd data={pageSchema({ path: PATH, name: TITLE, description: DESCRIPTION, type: TYPE })} />
    <LegalPage
      eyebrow="Voorwaarden"
      title="Algemene voorwaarden"
      lastUpdated={legal.lastUpdated}
      draft={isDraft}
    >
      <LegalSection title="1. Wie zijn we?">
        <p>
          Belise is een beautysalon van <Fill>{legal.ownerName}</Fill> (<Fill>{legal.legalForm}</Fill>
          ), {SALON.address.street}, {SALON.address.postalCity}. Ondernemingsnummer:{' '}
          <Fill>{legal.enterpriseNumber}</Fill>. Btw: <Fill>{legal.vatStatus}</Fill>.
        </p>
        <p>
          Contact: <Fill>{legal.email}</Fill> · <Fill>{legal.phone}</Fill>.
        </p>
      </LegalSection>

      <LegalSection title="2. Wanneer gelden deze voorwaarden?">
        <p>
          Deze voorwaarden gelden voor elke afspraak die je bij Belise maakt, online of op een
          andere manier. Door een account aan te maken of een afspraak te boeken, aanvaard je ze.
        </p>
      </LegalSection>

      <LegalSection title="3. Account">
        <p>
          Om online te boeken maak je een account aan. Je zorgt ervoor dat je gegevens juist zijn,
          zodat we je kunnen bereiken over je afspraak.{' '}
          Je moet minstens 16 jaar zijn om zelf een account aan te maken en te boeken. Ben je
          jonger, dan boekt een ouder of voogd voor jou en kom je in diens naam.
          Kleuring, mèches en balayage doen we vanaf 16 jaar, omdat haarkleurmiddelen niet bedoeld
          zijn voor jongere personen.
        </p>
      </LegalSection>

      <LegalSection title="4. Je afspraak">
        <ul>
          <li>
            Een online boeking is een aanvraag. Je afspraak staat vast zodra Belise ze
            bevestigt; je krijgt daarvan een e-mail.
          </li>
          <li>
            De prijzen op de site zijn in euro. Belise is vrijgesteld van btw (bijzondere
            vrijstellingsregeling voor kleine ondernemingen), er komt dus geen btw bij. De prijs die
            gold op het moment van je boeking blijft gelden.
          </li>
          <li>
            De duur van een behandeling is een richttijd. Een behandeling kan wat korter of langer
            duren, afhankelijk van je haar, nagels of huid.
          </li>
          <li>
            Ben je te laat, laat het dan zo snel mogelijk weten. Belise bekijkt per geval of je
            behandeling nog (volledig) kan doorgaan.
          </li>
          <li>
            Kom je voor nagels met een set die in een andere salon gezet is, dan rekenen we een
            supplement van €5 aan voor het verwijderen, omdat de verwijdermethode vooraf niet
            vastligt. Je voegt dit supplement toe bij het boeken.
          </li>
          <li>
            Je betaalt ter plaatse na de behandeling, met Payconiq of cash. Een overschrijving kan
            enkel in overleg. Je betaalt geen voorschot.
          </li>
          <li>Cadeaubonnen zijn één jaar geldig vanaf de aankoop.</li>
        </ul>
      </LegalSection>

      <LegalSection title="5. Annuleren en no-show">
        <p>
          Annuleren of verplaatsen is altijd kosteloos. Dat kan via <strong>Mijn afspraken</strong>{' '}
          in je account, of met een bericht via WhatsApp, Instagram of telefoon. Doe het wel zo
          vroeg mogelijk en als het kan minstens {CANCELLATION_TERM} vooraf, zodat
          iemand anders je plekje kan krijgen.
        </p>
        <p>
          Je kunt online hoogstens 2 afspraken tegelijk gepland hebben. Wil je verder vooruit
          plannen, stuur dan gerust een bericht.
        </p>
        <p>
          Kom je zonder verwittigen niet opdagen (no-show), dan wordt dat bij je klantgegevens
          genoteerd. Bij herhaalde no-shows kan Belise beslissen dat je niet meer online kunt
          boeken. Een afspraak vragen via een bericht blijft dan mogelijk. Er worden nooit kosten
          aangerekend.
        </p>
        <p>
          Kan Belise een afspraak niet laten doorgaan, dan laten we je dat zo snel mogelijk weten en
          zoeken we samen een nieuw moment. Je betaalt dan niets.
        </p>
      </LegalSection>

      <LegalSection title="6. Herroepingsrecht">
        <p>
          Boek je online, dan sluit je een overeenkomst op afstand. Je hebt dan het recht om binnen
          14 kalenderdagen na de bevestiging van je afspraak zonder opgave van redenen af te zien van je afspraak
          (herroepingsrecht, art. VI.47 Wetboek van economisch recht).
        </p>
        <p>
          Bij het boeken vraag je uitdrukkelijk dat je behandeling binnen die 14 dagen mag
          plaatsvinden. Je verliest je herroepingsrecht zodra de behandeling volledig is uitgevoerd
          (art. VI.53, 1°, WER). Herroep je vóór je afspraak, dan betaal je niets.
        </p>
        <p>Je kunt herroepen op een van deze manieren:</p>
        <ul>
          <li>
            via de knop <strong>Afspraak herroepen of annuleren</strong> bij je afspraak onder Mijn
            afspraken in je account (herroepingsfunctie). Je krijgt meteen een bevestiging per
            e-mail;
          </li>
          <li>
            met een duidelijke verklaring per e-mail of bericht aan Belise (zie hieronder), al dan
            niet met het modelformulier.
          </li>
        </ul>
        <p>
          Je herroept op tijd als je je verklaring verstuurt vóór het einde van de termijn van 14
          dagen.
        </p>
        <div className="mt-4 rounded-2xl border border-taupe/40 bg-canvas p-4 text-sm">
          <p className="font-medium text-primary">Modelformulier voor herroeping</p>
          <p className="mt-1 text-primary/70">
            (dit formulier alleen invullen en terugzenden als je de overeenkomst wilt herroepen)
          </p>
          <ul className="mt-3">
            <li>
              Aan: <Fill>{legal.ownerName}</Fill>, handelend onder de naam Belise,{' '}
              {SALON.address.street}, {SALON.address.postalCity}, <Fill>{legal.email}</Fill>
            </li>
            <li>
              Ik deel u hierbij mede dat ik onze overeenkomst betreffende de levering van de
              volgende dienst herroep:
            </li>
            <li>Besteld op:</li>
            <li>Datum en uur van de afspraak:</li>
            <li>Naam consument:</li>
            <li>Adres consument:</li>
            <li>Handtekening consument (alleen wanneer dit formulier op papier wordt ingediend):</li>
            <li>Datum:</li>
          </ul>
        </div>
      </LegalSection>

      <LegalSection title="7. Je gezondheid en veiligheid">
        <ul>
          <li>
            Meld vóór je behandeling allergieën, overgevoeligheden, zwangerschap, huidproblemen of
            medicatie die een rol kunnen spelen. Je kunt allergieën ook in je account bewaren.
          </li>
          <li>
            Belise mag een behandeling weigeren of aanpassen als die niet veilig is, bijvoorbeeld
            bij een infectie of beschadigde nagels of huid. Komt een probleem met het resultaat
            voort uit de toestand van je nagels, haar of huid, dan kan Belise beslissen dezelfde
            behandeling niet opnieuw uit te voeren.
          </li>
          <li>Volg de nazorgadviezen die je krijgt; zo blijft het resultaat het mooist.</li>
        </ul>
      </LegalSection>

      <LegalSection title="8. Klachten en garantie">
        <p>
          Ben je niet tevreden, laat het ons dan zo snel mogelijk weten, liefst binnen{' '}
          {COMPLAINT_TERM} na je behandeling. Belise kijkt dan graag hoe het kan worden rechtgezet.
          Die termijn is een vraag en beperkt je wettelijke rechten niet. Schade door eigen gebruik (bijvoorbeeld werken
          zonder handschoenen, nagels gebruiken als gereedschap) valt niet onder de garantie.
        </p>
        <p>
          Breekt er binnen een week na je behandeling een gelnagel af, dan mag je langskomen voor
          een gratis herstel.
        </p>
        <p>
          Komen we er samen niet uit, dan kun je terecht bij de Consumentenombudsdienst
          (consumentenombudsdienst.be).
        </p>
      </LegalSection>

      <LegalSection title="9. Aansprakelijkheid">
        <p>
          Belise werkt zorgvuldig en met professionele producten. Belise is aansprakelijk volgens de
          gewone wettelijke regels; deze voorwaarden beperken die aansprakelijkheid niet. Meld wel
          vooraf wat je weet over je gezondheid (punt 7): alleen dan kan Belise er rekening mee
          houden.
        </p>
      </LegalSection>

      <LegalSection title="10. Foto's">
        <p>
          Belise toont enkel foto&apos;s van je resultaat in het portfolio of op Instagram als je daar
          uitdrukkelijk toestemming voor gaf. Je kunt die toestemming altijd zelf intrekken bij Mijn
          gegevens in je account. Lees meer in onze{' '}
          <Link href="/privacy" className="text-accent-dark underline underline-offset-4">
            privacyverklaring
          </Link>
          .
        </p>
      </LegalSection>

      <LegalSection title="11. Toepasselijk recht">
        <p>
          Op deze voorwaarden is het Belgisch recht van toepassing. Bij een geschil zijn de
          rechtbanken bevoegd volgens de gewone regels van bevoegdheid, die je als consument
          beschermen.
        </p>
      </LegalSection>
    </LegalPage>
    </>
  );
}
