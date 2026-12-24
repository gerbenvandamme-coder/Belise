import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import WorkPhoto from '@/components/WorkPhoto';
import type { FreeDay } from '@/lib/nextFreeDays';
import type { PortfolioEntry } from '@/lib/portfolio';
import { CONTACT, SALON } from '@/lib/salon';
import {
  formatDurationRange,
  formatPriceRange,
  getDurationRange,
  getMainTreatments,
  getPriceRange,
  type TreatmentCategory,
} from '@/lib/treatments';

const FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent';
const HEADING =
  'font-serif text-4xl leading-[1.05] tracking-[-0.02em] text-stone-900 sm:text-5xl lg:text-6xl';
const TEXT_LINK = `inline-flex items-center gap-2 py-2 text-[15px] font-medium text-accent-dark underline decoration-accent/40 underline-offset-[6px] transition-colors hover:decoration-accent ${FOCUS}`;

const WEEKDAY = new Intl.DateTimeFormat('nl-BE', { weekday: 'long', timeZone: 'UTC' });
const DAY = new Intl.DateTimeFormat('nl-BE', { day: 'numeric', month: 'long', timeZone: 'UTC' });

/** Plaats en achtergrond per tegel: één grote foto, daarrond vijf kleinere. */
const WORK_TILES = [
  'col-span-2 row-span-2 bg-[#F1DADF]',
  'bg-[#EFE3D3]',
  'bg-[#F6EAE3]',
  'bg-[#F6EAE3]',
  'bg-[#7A4652]',
  'col-span-2 bg-[#F3E9DC] lg:col-span-4 lg:hidden',
] as const;

/** Recent werk op groot formaat. Elke foto opent groot in het portfolio. */
export function HomeWork({ entries }: { entries: readonly PortfolioEntry[] }) {
  if (entries.length === 0) return null;
  return (
    <section aria-labelledby="work-heading" className="mx-auto max-w-7xl px-6 pb-20 lg:px-8 lg:pb-28">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <h2 id="work-heading" className={HEADING}>
          Recent werk
        </h2>
        <Link href="/portfolio" className={TEXT_LINK}>
          Alle foto&apos;s
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
      <ul className="mt-8 grid grid-cols-2 gap-3 sm:gap-4 lg:mt-10 lg:grid-cols-4">
        {entries.slice(0, WORK_TILES.length).map((entry, index) => (
          <li key={entry.id} className={`reveal overflow-hidden rounded-[1.75rem] ${WORK_TILES[index]}`}>
            <Link
              href={`/portfolio#foto-${encodeURIComponent(entry.id)}`}
              aria-label={`${entry.title} groot bekijken`}
              className={`group relative block ${
                index === WORK_TILES.length - 1 ? 'aspect-[2/1]' : 'aspect-square'
              } rounded-[1.75rem] ${FOCUS} focus-visible:-outline-offset-4`}
            >
              <WorkPhoto
                entry={entry}
                alt=""
                sizes={index === 0 ? '(min-width: 1024px) 38rem, 92vw' : '(min-width: 1024px) 19rem, 46vw'}
                cutoutClassName={index === 0 ? 'p-6 sm:p-12' : 'p-3 sm:p-6'}
                className="ease-luxe transition-transform duration-700 group-hover:scale-[1.04] motion-reduce:transition-none"
              />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

const PRICES_PER_CATEGORY = 4;

/** Korte prijslijst: de eerste behandelingen per categorie, zoals op een gedrukte kaart. */
export function HomePrices({ categories }: { categories: readonly TreatmentCategory[] }) {
  return (
    <section aria-labelledby="prices-heading" className="mx-auto max-w-7xl px-6 pb-20 lg:px-8 lg:pb-28">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <h2 id="prices-heading" className={HEADING}>
          Wat het kost
        </h2>
        <Link href="/behandelingen" className={TEXT_LINK}>
          Volledige prijslijst
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
      <div className="mt-8 grid gap-10 md:grid-cols-2 lg:mt-10 lg:grid-cols-[repeat(auto-fit,minmax(18rem,1fr))] lg:gap-14">
        {categories.map((category) => (
          <div key={category.id}>
            <h3 className="font-serif text-2xl text-stone-900">{category.title}</h3>
            <ul className="mt-3 divide-y divide-taupe/40 border-y border-taupe/40">
              {getMainTreatments(category)
                .slice(0, PRICES_PER_CATEGORY)
                .map((item) => {
                  const price = getPriceRange(item);
                  const duration = getDurationRange(item);
                  return (
                    <li key={item.id}>
                      <Link
                        href={`/booking?item=${encodeURIComponent(item.id)}`}
                        className={`group flex items-baseline justify-between gap-4 py-3 ${FOCUS}`}
                      >
                        <span className="min-w-0 text-[15px] leading-snug text-primary transition-colors group-hover:text-accent-dark">
                          {item.title}
                          <span className="block text-[13px] text-primary/70">
                            {formatDurationRange(duration.min, duration.max)}
                          </span>
                          <span className="sr-only">, nu boeken</span>
                        </span>
                        <span className="shrink-0 font-serif text-lg tabular-nums text-primary">
                          {formatPriceRange(price.min, price.max)}
                        </span>
                      </Link>
                    </li>
                  );
                })}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Eerstvolgende vrije dagen. Zonder database of vrije dag blijft enkel de knop naar de kalender. */
export function HomeFreeDays({ days }: { days: readonly FreeDay[] }) {
  return (
    <section aria-labelledby="days-heading" className="mx-auto max-w-7xl px-6 pb-20 lg:px-8 lg:pb-28">
      <div className="rounded-[2rem] bg-[#7A4652] px-6 py-10 text-canvas sm:px-10 lg:px-14 lg:py-14">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
          <h2
            id="days-heading"
            className="font-serif text-4xl leading-[1.05] tracking-[-0.02em] sm:text-5xl"
          >
            {days.length > 0 ? 'Eerstvolgende vrije dagen' : 'Zoek een moment dat past'}
          </h2>
          <Link
            href="/booking"
            className="inline-flex items-center gap-2 rounded-full bg-canvas px-6 py-3 text-sm font-medium text-accent-dark transition-colors hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-canvas"
          >
            {days.length > 0 ? 'Andere dag kiezen' : 'Bekijk de kalender'}
          </Link>
        </div>
        {days.length > 0 && (
          <ul className="mt-8 grid gap-x-10 sm:grid-cols-2 lg:mt-10 lg:grid-cols-4">
            {days.map(({ dateKey, firstTime }) => {
              const date = new Date(`${dateKey}T12:00:00Z`);
              return (
                <li key={dateKey} className="border-t border-canvas/30">
                  <Link
                    href={`/booking?dag=${dateKey}`}
                    className="group flex items-end justify-between gap-4 py-5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-canvas"
                  >
                    <span>
                      <span className="block text-sm text-canvas/85 first-letter:uppercase">{WEEKDAY.format(date)}</span>
                      <span className="mt-1 block font-serif text-3xl leading-none">{DAY.format(date)}</span>
                      <span className="mt-2.5 block text-sm text-canvas/85">Vrij vanaf {firstTime}</span>
                    </span>
                    <ArrowRight
                      size={18}
                      aria-hidden="true"
                      className="mb-0.5 shrink-0 transition-transform duration-300 group-hover:translate-x-1 motion-reduce:transition-none"
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

/** Adres, parkeren en betalen: wat je moet weten voor je vertrekt. */
export function HomeVisit() {
  const query = encodeURIComponent(`${SALON.address.street}, ${SALON.address.postalCity}, België`);
  return (
    <section aria-labelledby="visit-heading" className="mx-auto max-w-7xl px-6 pb-20 lg:px-8 lg:pb-28">
      <div className="grid gap-8 lg:grid-cols-[1.1fr_1fr] lg:gap-16">
        <div>
          <h2 id="visit-heading" className={HEADING}>
            {SALON.address.street}
            <span className="block text-primary/70">{SALON.address.postalCity}</span>
          </h2>
          <div className="mt-6 flex flex-wrap gap-x-8 gap-y-1">
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${query}`}
              target="_blank"
              rel="noopener noreferrer"
              className={TEXT_LINK}
            >
              Route plannen
            </a>
            <a href={`tel:+${CONTACT.phoneInternational}`} className={TEXT_LINK}>
              {CONTACT.phone}
            </a>
            <Link href="/over" className={TEXT_LINK}>
              Over Belise
            </Link>
          </div>
        </div>
        <dl className="divide-y divide-taupe/40 border-y border-taupe/40 text-[15px] leading-relaxed">
          <div className="grid gap-1 py-5 sm:grid-cols-[7rem_1fr] sm:gap-6">
            <dt className="font-medium text-primary">Parkeren</dt>
            <dd className="text-primary/75">{SALON.parking}</dd>
          </div>
          <div className="grid gap-1 py-5 sm:grid-cols-[7rem_1fr] sm:gap-6">
            <dt className="font-medium text-primary">Betalen</dt>
            <dd className="text-primary/75">{SALON.payment}</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
