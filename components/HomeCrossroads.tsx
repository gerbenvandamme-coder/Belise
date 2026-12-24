import Image from 'next/image';
import { NAIL_DESIGNER_ENABLED } from '@/lib/features';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import NailCanvas from '@/components/NailCanvas';
import type { Cutout } from '@/lib/showcase';

const FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent';
const CARD =
  'reveal ease-luxe group relative flex min-h-[15rem] flex-col justify-between overflow-hidden rounded-[2rem] p-7 transition-[transform,box-shadow] duration-500 hover:-translate-y-1 active:scale-[0.985] active:duration-150 motion-reduce:transition-none motion-reduce:hover:translate-y-0 motion-reduce:active:scale-100 sm:p-8';
// Eén warme kleurfamilie in effen vlakken, van diep rozenhout (belangrijkst) naar ivoor.
const TONE = {
  rosewood: `${CARD} shadow-luxe-lg bg-[#7A4652] text-canvas hover:shadow-luxe-lg`,
  rose: `${CARD} shadow-luxe bg-[#F1DADF] ring-1 ring-[#E2C3C9]/60 hover:shadow-luxe-lg`,
  blush: `${CARD} shadow-luxe bg-[#F6EAE3] ring-1 ring-taupe/30 hover:shadow-luxe-lg`,
  champagne: `${CARD} shadow-luxe bg-[#F3E9DC] ring-1 ring-taupe/35 hover:shadow-luxe-lg`,
  ivory: `${CARD} shadow-luxe bg-card ring-1 ring-taupe/25 hover:shadow-luxe-lg`,
} as const;

function Head({ label, dark = false }: { label: string; dark?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span
        className={`text-[11px] font-semibold uppercase tracking-[0.2em] ${dark ? 'text-[#F3DCE0]' : 'text-accent-dark'}`}
      >
        {label}
      </span>
      <span
        aria-hidden="true"
        className={`flex h-9 w-9 items-center justify-center rounded-full border transition-all duration-500 group-hover:rotate-12 group-hover:bg-accent group-hover:text-white motion-reduce:transition-none motion-reduce:group-hover:rotate-0 ${
          dark ? 'border-white/35 text-canvas' : 'border-primary/15 text-primary'
        }`}
      >
        <ArrowUpRight size={16} />
      </span>
    </div>
  );
}

/**
 * Kruispunt op de homepage: de belangrijkste bestemmingen, op volgorde van belang.
 * boeken, behandelingen, portfolio, designer, over, contact.
 */
export default function HomeCrossroads({
  categories,
  cutouts,
  ownerPhoto = '/assets/Front/Clean%20front%20picture.jpg',
}: {
  categories: readonly { title: string; fromPrice: string }[];
  cutouts: readonly Cutout[];
  /** Foto van de zaakvoerder, beheerd in /admin → Website. */
  ownerPhoto?: string;
}) {
  const work = cutouts.slice(0, 3);
  const workPoses = [
    'group-hover:-translate-y-1.5',
    'group-hover:-translate-y-3',
    'group-hover:-translate-y-1.5',
  ];

  return (
    <section aria-labelledby="crossroads-heading" className="mx-auto max-w-7xl px-6 pb-20 lg:px-8 lg:pb-28">
      <div className="max-w-2xl">
        <p className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.1em] text-accent-dark">
          <span aria-hidden="true" className="stroke-view h-px w-8 bg-accent" />
          Ontdek Belise
        </p>
        <h2
          id="crossroads-heading"
          className="mt-4 font-serif text-4xl leading-[1.05] tracking-[-0.02em] text-stone-900 sm:text-5xl lg:text-6xl"
        >
          Waar wil je <span className="text-primary/80">naartoe?</span>
        </h2>
      </div>

      <div className="mt-10 grid gap-4 lg:grid-cols-6">
        {/* Boeken */}
        <Link href="/booking" className={`${TONE.rosewood} lg:col-span-4 ${FOCUS}`}>
          <Head label="Boeken" dark />
          <div className="relative mt-10">
            <h3 className="font-serif text-4xl leading-none sm:text-5xl">
              Afspraak <span className="text-[#F6DDE2]">maken</span>
            </h3>
            <p className="mt-4 max-w-md text-[15px] leading-relaxed text-canvas/80">
              Kies je behandeling en een moment dat past. Je ziet meteen wanneer er plaats is.
            </p>
          </div>
        </Link>

        {/* Behandelingen */}
        <Link href="/behandelingen" className={`${TONE.rose} lg:col-span-2 ${FOCUS}`}>
          <Head label="Behandelingen" />
          <div className="mt-10">
            <h3 className="font-serif text-3xl leading-tight text-stone-900">Behandelingen &amp; prijzen</h3>
            <ul className="mt-4 divide-y divide-primary/10 text-[14px] text-primary/80">
              {categories.map(({ title, fromPrice }) => (
                <li key={title} className="flex items-baseline justify-between gap-4 py-2">
                  <span>{title}</span>
                  <span className="shrink-0 tabular-nums">vanaf {fromPrice}</span>
                </li>
              ))}
            </ul>
          </div>
        </Link>

        {/* Portfolio */}
        <Link
          href="/portfolio"
          className={`${TONE.blush} ${NAIL_DESIGNER_ENABLED ? 'lg:col-span-3' : 'lg:col-span-6'} ${FOCUS}`}
        >
          <Head label="Portfolio" />
          <div className="mt-8 grid items-end gap-8 lg:grid-cols-[1fr_2fr]">
            {work.length > 0 && (
              <div aria-hidden="true" className="pointer-events-none grid grid-cols-3 gap-2 sm:gap-6 lg:order-2">
                {work.map((cutout, index) => (
                  <div
                    key={cutout.src}
                    className={`ease-luxe relative aspect-square transition-transform duration-700 motion-reduce:transition-none ${workPoses[index]}`}
                  >
                    <Image
                      src={cutout.src}
                      alt=""
                      fill
                      sizes="(min-width: 1024px) 16rem, 30vw"
                      className="object-contain drop-shadow-[0_12px_14px_rgba(60,40,30,0.18)]"
                    />
                  </div>
                ))}
              </div>
            )}
            <div>
              <h3 className="font-serif text-3xl leading-tight text-stone-900 sm:text-4xl">Ons werk</h3>
              <p className="mt-2 max-w-xs text-[14px] leading-relaxed text-primary/70">
                Bekijk eerdere nagelsets en haarstylings. Zie je iets dat je mooi vindt? Neem de foto mee
                als inspiratie bij je boeking.
              </p>
            </div>
          </div>
        </Link>

        {/* Designer: uitgezet via lib/features.ts */}
        {NAIL_DESIGNER_ENABLED && (
        <Link href="/designer" className={`${TONE.champagne} min-h-[19rem] lg:col-span-3 ${FOCUS}`}>
          <Head label="Nageldesigner" />
          <div className="mt-6 grid items-end gap-5 sm:grid-cols-[1fr_1.15fr]">
            <div>
              <h3 className="font-serif text-3xl leading-tight text-stone-900">
                Twijfel je over <span className="text-accent-dark">vorm of kleur?</span>
              </h3>
              <p className="mt-3 max-w-xs text-[14px] leading-relaxed text-primary/65">
                Test je ideale set live op een echte hand, voor je naar de salon komt.
              </p>
            </div>
            <div
              aria-hidden="true"
              className="ease-luxe overflow-hidden rounded-2xl ring-1 ring-taupe/40 transition-transform duration-700 group-hover:scale-[1.03] motion-reduce:transition-none"
            >
              <NailCanvas
                shape="almond"
                length="medium"
                baseColor="#7E2F43"
                accentColor="#F5F0E8"
                finish="glossy"
                pattern="solid"
                accentRingOnly={false}
                hand="goud"
                className="rounded-none"
              />
            </div>
          </div>
        </Link>
        )}

        {/* Over */}
        <Link href="/over" className={`${TONE.champagne} lg:col-span-3 ${FOCUS}`}>
          <Head label="Over" />
          <div className="mt-10 flex items-end justify-between gap-6">
            <div>
              <h3 className="font-serif text-3xl leading-tight text-stone-900">Over Belise</h3>
              <p className="mt-2 max-w-xs text-[14px] leading-relaxed text-primary/65">
                Wie je behandelt en hoe een afspraak verloopt.
              </p>
            </div>
            <div className="relative h-24 w-20 shrink-0 overflow-hidden rounded-2xl ring-1 ring-taupe/30 transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none">
              <Image
                src={ownerPhoto}
                unoptimized={!ownerPhoto.startsWith('/')}
                alt=""
                fill
                sizes="5rem"
                className="object-cover"
              />
            </div>
          </div>
        </Link>

        {/* Contact */}
        <Link href="/contact" className={`${TONE.ivory} lg:col-span-3 ${FOCUS}`}>
          <Head label="Contact" />
          <div className="mt-10">
            <h3 className="font-serif text-3xl leading-tight text-stone-900">Contact &amp; route</h3>
            <p className="mt-2 max-w-xs text-[14px] leading-relaxed text-primary/65">
              Bel, stuur een bericht of bekijk de kaart. Nanovestraat 71 A, Opwijk.
            </p>
          </div>
        </Link>
      </div>
    </section>
  );
}
