import type { Metadata } from 'next';
import JsonLd from '@/components/JsonLd';
import { pageMetadata } from '@/lib/seo';
import { pageSchema } from '@/lib/structuredData';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import Ornament from '@/components/Ornament';
import PageHeader from '@/components/PageHeader';
import { SALON } from '@/lib/salon';
import { fetchSiteContent } from '@/lib/siteContent';
import { createPublicSupabase } from '@/lib/supabasePublic';

const TITLE = 'Over Belise | Beautysalon in Opwijk';
const DESCRIPTION =
  'Maak kennis met Belise: een beautysalon in Opwijk waar elke behandeling op afspraak en met aandacht gebeurt.';

const PATH = '/over';
const TYPE = 'AboutPage';

export const metadata: Metadata = pageMetadata(PATH, TITLE, DESCRIPTION);

const PRINCIPLES = [
  {
    title: 'Vooraf',
    text: 'Je kiest online je behandeling en een vrij moment. Je kunt een foto van je huidige nagels of haar meesturen, en een voorbeeld van wat je wilt.',
  },
  {
    title: 'In de salon',
    text: `Je komt langs in de ${SALON.address.street} in Opwijk. Enkel op afspraak, dus er is tijd om eerst te overleggen wat je wilt.`,
  },
  {
    title: 'Achteraf',
    text: 'Je betaalt ter plaatse met Payconiq of cash. Breekt er binnen een week een gelnagel af, dan wordt die gratis hersteld.',
  },
] as const;

// Tekst en foto's worden beheerd in /admin → Website en elke minuut ververst.
export const revalidate = 60;

export default async function OverPage() {
  const site = await fetchSiteContent(createPublicSupabase());
  const ownerName = site.ownerName;

  return (
    <main className="flex-1">
      <JsonLd data={pageSchema({ path: PATH, name: TITLE, description: DESCRIPTION, type: TYPE })} />
      <section className="mx-auto max-w-6xl px-6 pb-14 pt-12 lg:px-8 lg:pb-20 lg:pt-16">
        <div className="grid items-center gap-12 lg:grid-cols-[1.2fr_1fr] lg:gap-16">
          <div>
            <PageHeader
              eyebrow="Over Belise"
              title={
                <>
                  Tijd nemen voor <span className="text-accent">jou</span>
                </>
              }
            >
              <p>
                Belise is een beautysalon in Opwijk voor nagels, ontharing en haarverzorging. Je komt
                op afspraak, zodat er ruimte is voor een goed gesprek en een resultaat waar je
                tevreden mee bent.
              </p>
            </PageHeader>

            {site.story.length > 0 && (
              <div className="mt-8 max-w-xl space-y-4 text-[15px] leading-relaxed text-primary/75">
                {site.story.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </div>
            )}

            <div className="mt-10 flex flex-col gap-3 sm:flex-row">
              <Link
                href="/booking"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-6 py-3 text-[13px] font-medium text-canvas transition-colors hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                Afspraak maken
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
              <Link
                href="/contact"
                className="inline-flex items-center justify-center rounded-full border border-primary/25 px-6 py-3 text-[13px] font-medium text-primary transition-colors hover:border-primary hover:bg-blush/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                Contact
              </Link>
            </div>
          </div>

          <figure className="relative mx-auto w-full max-w-[19rem] sm:max-w-sm lg:ml-auto lg:mr-4 lg:max-w-[22rem]">
            <div className="relative">
              <div
                aria-hidden="true"
                className="frame-settle pointer-events-none absolute inset-0 translate-x-3 translate-y-3 rounded-[2rem] border border-taupe/70 sm:translate-x-5 sm:translate-y-5"
              />
              <div className="shadow-luxe-lg relative aspect-[4/5] w-full overflow-hidden rounded-[2rem] ring-1 ring-taupe/30">
                <Image
                  src={site.aboutPhoto}
                  unoptimized={!site.aboutPhoto.startsWith('/')}
                  alt={ownerName ? `${ownerName}, zaakvoerder van Belise` : 'Zaakvoerder van Belise'}
                  fill
                  priority
                  sizes="(min-width: 1024px) 40vw, 90vw"
                  className="object-cover"
                />
              </div>
            </div>
            <figcaption className="mt-8 flex items-center gap-3 text-[13px] text-primary/70">
              <span aria-hidden="true" className="hairline h-px flex-1" />
              {ownerName ?? 'Zaakvoerder'}
              <span aria-hidden="true" className="hairline h-px flex-1" />
            </figcaption>
          </figure>
        </div>
      </section>

      <Ornament className="px-6" />

      <section className="mx-auto max-w-6xl px-6 py-14 lg:px-8 lg:py-20">
        <h2 className="font-serif text-3xl text-stone-900 sm:text-4xl">Zo verloopt je afspraak</h2>
        <ul className="mt-8 grid gap-8 md:grid-cols-3 md:gap-10">
          {PRINCIPLES.map(({ title, text }) => (
            <li key={title} className="reveal border-t border-taupe pt-5">
              <h3 className="font-serif text-2xl text-stone-900">{title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-primary/75">{text}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* Verschijnt vanzelf zodra er salonfoto's staan in /admin → Website. */}
      {site.salonPhotos.length > 0 && (
      <section className="mx-auto max-w-6xl px-6 pb-20 lg:px-8 lg:pb-28">
        <div className="max-w-2xl">
          <p className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.1em] text-accent-dark">
            <span aria-hidden="true" className="stroke-view h-px w-8 bg-accent" />
            De salon
          </p>
          <h2 className="mt-4 font-serif text-3xl leading-[1.05] tracking-[-0.02em] text-stone-900 sm:text-4xl">
            Een kijkje <span className="text-primary/80">binnen</span>
          </h2>
        </div>

          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {site.salonPhotos.map((src, index) => (
              <li
                key={src}
                className="reveal shadow-luxe relative aspect-[4/3] overflow-hidden rounded-[1.75rem] ring-1 ring-taupe/25"
              >
                <Image
                  src={src}
                  unoptimized={!src.startsWith('/')}
                  alt={`Salon Belise, foto ${index + 1}`}
                  fill
                  sizes="(min-width: 1024px) 30vw, (min-width: 640px) 45vw, 90vw"
                  className="object-cover"
                />
              </li>
            ))}
          </ul>
      </section>
      )}
    </main>
  );
}
