import Image from 'next/image';
import Link from 'next/link';
import { Palette } from 'lucide-react';
import { NAIL_DESIGNER_ENABLED } from '@/lib/features';
import BeautyLacquer from '@/components/BeautyLacquer';
import { HomeFreeDays, HomePrices, HomeVisit, HomeWork } from '@/components/HomeSections';
import JsonLd from '@/components/JsonLd';
import { pageSchema } from '@/lib/structuredData';
import { SALON } from '@/lib/salon';
import { SITE_DESCRIPTION } from '@/lib/site';
import { TREATMENT_CATEGORIES, visibleCategories } from '@/lib/treatments';
import { fetchTreatmentCategories } from '@/lib/services';
import { fetchNextFreeDays } from '@/lib/nextFreeDays';
import { loadPortfolioEntries, pickHomeWork } from '@/lib/portfolioEntries';
import { createPublicSupabase } from '@/lib/supabasePublic';
import { fetchSiteContent } from '@/lib/siteContent';

// Tarieven worden elke minuut opnieuw opgehaald, zodat wijzigingen in /admin snel zichtbaar zijn.
export const revalidate = 60;

const buttonBase =
  'inline-flex items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-medium sm:px-6 transition-all duration-200 active:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent motion-reduce:transition-none motion-reduce:active:scale-100';

export default async function HomePage() {
  const client = createPublicSupabase();
  const [allCategories, site, work, freeDays] = await Promise.all([
    client ? fetchTreatmentCategories(client) : TREATMENT_CATEGORIES,
    fetchSiteContent(client),
    loadPortfolioEntries(client).then(pickHomeWork),
    fetchNextFreeDays(client, 4),
  ]);
  const categories = visibleCategories(allCategories);
  const remote = (src: string) => !src.startsWith('/');

  return (
    <main id="top" className="flex-1">
      <JsonLd data={pageSchema({ path: '/', name: 'Belise Beauty – beautysalon in Opwijk', description: SITE_DESCRIPTION })} />
      {/* Hero */}
      <section className="mx-auto max-w-7xl px-6 pb-20 pt-12 lg:px-8 lg:pb-24 lg:pt-16">
        <p className="relative z-10 flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.1em] text-accent-dark">
          <span aria-hidden="true" className="stroke-in h-px w-8 bg-accent" />
          Beautysalon · Opwijk
        </p>
        <div className="mt-6 grid items-center gap-10 lg:mt-5 lg:grid-cols-[1.3fr_1fr] lg:gap-16">
          <div>
          <h1 className="relative isolate max-w-full font-serif leading-none text-stone-900">
            {/* Zachte lichte waas achter de titel, zodat de marmeraders het logo niet doorkruisen. */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -inset-x-10 -inset-y-8 -z-10 rounded-[50%] bg-canvas/70 blur-2xl"
            />
            <Image
              src="/brand/belise-wordmark-hero.png"
              alt="Belise"
              width={1852}
              height={648}
              priority
              sizes="(min-width: 1024px) 30rem, 70vw"
              className="block h-auto w-[clamp(15rem,62vw,30rem)] select-none"
              draggable={false}
            />
            <span className="mt-3 block pl-[0.35em] text-[length:clamp(2rem,6vw,4.75rem)] font-normal italic leading-none tracking-[0.01em] text-accent">
              <BeautyLacquer />
            </span>
            <span className="sr-only"> – beautysalon in Opwijk voor nagels, ontharing en haarverzorging</span>
          </h1>

            <p className="relative mt-6 max-w-md text-base leading-relaxed text-primary/75 sm:text-lg lg:mt-9">
              Gelnagels, ontharing met wax en haarverzorging in Opwijk. Je komt op afspraak en ziet
              online meteen wanneer er plaats is.
            </p>

            <div className="mt-6 flex flex-wrap gap-3 lg:mt-8">
              <Link
                href="/booking"
                className={`${buttonBase} bg-primary text-canvas shadow-sm hover:bg-accent hover:shadow-md`}
              >
                Afspraak maken
              </Link>
              {NAIL_DESIGNER_ENABLED ? (
                <Link
                  href="/designer"
                  className={`${buttonBase} border border-primary/25 text-primary hover:border-primary hover:bg-blush/50`}
                >
                  <Palette size={16} aria-hidden="true" />
                  Ontwerp je nagels
                </Link>
              ) : (
                <Link
                  href="/portfolio"
                  className={`${buttonBase} border border-primary/25 text-primary hover:border-primary hover:bg-blush/50`}
                >
                  Bekijk ons werk
                </Link>
              )}
            </div>

            <ul className="mt-8 hidden flex-wrap gap-x-6 gap-y-2 text-sm text-primary/70 lg:flex">
              <li>{SALON.address.street}, Opwijk</li>
              <li>Betalen met Payconiq of cash</li>
              <li>Geen voorschot</li>
            </ul>
          </div>

          <figure className="relative mx-auto mt-8 w-full max-w-[19rem] sm:max-w-sm lg:ml-auto lg:mr-6 lg:mt-12 lg:max-w-[22rem]">
            <div className="relative">
            {/* Verschoven kaderlijn achter de foto */}
            <div
              aria-hidden="true"
              className="frame-settle pointer-events-none absolute inset-0 translate-x-3 translate-y-3 rounded-[2rem] border border-taupe/70 sm:translate-x-5 sm:translate-y-5"
            />
            <div className="shadow-luxe-lg relative aspect-[4/5] w-full overflow-hidden rounded-[2rem] ring-1 ring-taupe/30">
              {/* De foto is iets uitvergroot, verankerd onderaan, zodat de uitsnede hieronder exact meeschaalt. */}
              <div
                className="absolute inset-x-0 top-0 aspect-[1536/2752] origin-bottom scale-[1.3]"
              >
                <Image
                  src={site.heroPhoto}
                  alt={site.ownerName ? `${site.ownerName}, zaakvoerder van Belise` : 'Zaakvoerder van Belise'}
                  fill
                  priority
                  unoptimized={remote(site.heroPhoto)}
                  sizes="(min-width: 1024px) 40vw, 90vw"
                  className="object-cover"
                />
              </div>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-[2rem] ring-1 ring-inset ring-white/40"
              />
            </div>
            {/* Dezelfde foto, uitgeknipt: hoofd en schouders steken boven het kader uit. Onderaan blijft het afgesneden. */}
            {site.heroCutout && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 [clip-path:inset(-30%_-12%_0_-12%_round_0_0_2rem_2rem)]"
            >
              <div className="absolute inset-x-0 top-0 aspect-[1536/2752] origin-bottom scale-[1.3]">
                <Image
                  src={site.heroCutout}
                  unoptimized={remote(site.heroCutout)}
                  alt=""
                  fill
                  priority
                  sizes="(min-width: 1024px) 40vw, 90vw"
                  className="select-none object-cover"
                  draggable={false}
                />
              </div>
            </div>
            )}
            </div>
          </figure>
        </div>

      </section>

      <HomeWork entries={work} />
      <HomePrices categories={categories} />
      <HomeFreeDays days={freeDays} />
      <HomeVisit />
    </main>
  );
}