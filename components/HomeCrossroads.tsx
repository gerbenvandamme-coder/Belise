import Image from 'next/image';
import { NAIL_DESIGNER_ENABLED } from '@/lib/features';
import Link from 'next/link';
import { ArrowUpRight, Instagram, MapPin, MessageCircle, Phone } from 'lucide-react';
import NailCanvas from '@/components/NailCanvas';
import { CONTACT, SALON } from '@/lib/salon';
import type { Cutout } from '@/lib/showcase';

const FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent';
const CARD =
  'reveal ease-luxe group relative flex min-h-[15rem] flex-col justify-between overflow-hidden rounded-[2rem] p-7 transition-[transform,box-shadow] duration-500 hover:-translate-y-1 motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:p-8';
// Eén warme kleurfamilie, van diep rozenhout (belangrijkst) naar ivoor: een rustige overloop.
const TONE = {
  rosewood: `${CARD} shadow-luxe-lg bg-gradient-to-br from-[#7A4652] via-[#8E5763] to-[#A46F79] text-canvas hover:shadow-luxe-lg`,
  rose: `${CARD} shadow-luxe bg-gradient-to-br from-[#EBCFD4] to-[#F6E5E8] ring-1 ring-[#E2C3C9]/60 hover:shadow-luxe-lg`,
  blush: `${CARD} shadow-luxe bg-gradient-to-br from-[#F2E3DC] to-[#FAF1EC] ring-1 ring-taupe/30 hover:shadow-luxe-lg`,
  champagne: `${CARD} shadow-luxe bg-gradient-to-br from-[#EEE2D2] to-[#F8F1E7] ring-1 ring-taupe/35 hover:shadow-luxe-lg`,
  ivory: `${CARD} shadow-luxe bg-card ring-1 ring-taupe/25 hover:shadow-luxe-lg`,
} as const;

const TITLE = 'font-serif text-4xl leading-[1.05] text-stone-900 lg:text-5xl';
const TEXT = 'mt-3 text-base leading-relaxed text-primary/70';

/** Welke vaste sets op de portfoliotegel komen: wisselend van kleur, met een nette uitsnede. */
const TILE_NAILS = [11, 0, 14, 1] as const;
/** Lichte draai per foto; bij hover waaiert de rij open. */
const WORK_POSES = [
  '-rotate-6 group-hover:-translate-x-3 group-hover:-rotate-[12deg]',
  'group-hover:-translate-y-3',
  '-rotate-3 group-hover:-translate-y-2 group-hover:-rotate-6',
  'group-hover:-translate-y-4',
  'rotate-3 group-hover:-translate-y-2 group-hover:rotate-6',
  'group-hover:-translate-y-3',
  'rotate-6 group-hover:translate-x-3 group-hover:rotate-[12deg]',
] as const;
const CONTACT_ICONS = [Phone, MessageCircle, Instagram, MapPin] as const;

/** Wisselt nagels en haar af: hand, kapsel, hand, kapsel ... */
function pickWork(nails: readonly Cutout[], hair: readonly Cutout[]): Cutout[] {
  const hands = TILE_NAILS.flatMap((index) => nails[index] ?? []);
  return hands.flatMap((hand, index) => (hair[index] ? [hand, hair[index]] : [hand]));
}

function Head({ n, label, dark = false }: { n: string; label: string; dark?: boolean }) {
  return (
    <div className="relative flex items-center justify-between">
      <span
        className={`text-[11px] font-semibold uppercase tracking-[0.2em] ${dark ? 'text-[#F3DCE0]' : 'text-accent-dark'}`}
      >
        {n} · {label}
      </span>
      <span
        aria-hidden="true"
        className={`flex h-9 w-9 items-center justify-center rounded-full border transition-all duration-500 group-hover:rotate-12 group-hover:bg-accent group-hover:text-white motion-reduce:transition-none motion-reduce:group-hover:rotate-0 ${
          dark ? 'border-white/35 text-canvas' : 'border-primary/15 bg-white/60 text-primary'
        }`}
      >
        <ArrowUpRight size={16} />
      </span>
    </div>
  );
}

/**
 * Kruispunt op de homepage: de belangrijkste bestemmingen, op volgorde van belang.
 * 01 boeken, 02 behandelingen, 03 portfolio, 04 designer, 05 over, 06 contact.
 */
export default function HomeCrossroads({
  categoryTitles,
  cutouts,
  hairCutouts,
  ownerCutout,
  ownerPhoto = '/assets/Front/Clean%20front%20picture.jpg',
}: {
  categoryTitles: readonly string[];
  cutouts: readonly Cutout[];
  hairCutouts: readonly Cutout[];
  /** Vrijstaand portret. Ontbreekt het, dan tonen we de gewone foto in een kader. */
  ownerCutout: string | null;
  /** Foto van de zaakvoerder, beheerd in /admin → Website. */
  ownerPhoto?: string;
}) {
  const work = pickWork(cutouts, hairCutouts);
  const bookingHand = cutouts[1];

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
        {/* 01 Boeken */}
        <Link href="/booking" className={`${TONE.rosewood} lg:col-span-4 ${FOCUS}`}>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-[#F3C9D2]/25 blur-3xl transition-transform duration-700 group-hover:scale-125 motion-reduce:transition-none"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-3 rounded-[1.6rem] border border-white/20"
          />
          {bookingHand && (
            <div
              aria-hidden="true"
              className="ease-luxe pointer-events-none absolute -bottom-10 right-8 hidden h-60 w-52 rotate-[8deg] transition-transform duration-700 group-hover:-translate-y-3 group-hover:rotate-[4deg] motion-reduce:transition-none sm:block md:right-20 lg:right-8 xl:right-16 xl:h-72 xl:w-64"
            >
              <Image
                src={bookingHand.src}
                alt=""
                fill
                sizes="16rem"
                className="object-contain drop-shadow-[0_16px_20px_rgba(40,10,20,0.35)]"
              />
            </div>
          )}
          <Head n="01" label="Boeken" dark />
          <div className="relative mt-10 sm:max-w-[50%] xl:max-w-[55%]">
            <h3 className="font-serif text-5xl leading-none lg:text-6xl">
              Afspraak <span className="text-[#F6DDE2]">maken</span>
            </h3>
            <p className="mt-4 max-w-md text-base leading-relaxed text-canvas/85">
              Kies je behandeling en een moment dat past. Je ziet meteen wanneer er plaats is.
            </p>
          </div>
        </Link>

        {/* 02 Behandelingen */}
        <Link href="/behandelingen" className={`${TONE.rose} lg:col-span-2 ${FOCUS}`}>
          {/* Op een staande tablet is deze tegel breed en leeg: de foto vloeit er rechts in over. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 hidden w-[55%] sm:block lg:hidden [-webkit-mask-image:linear-gradient(to_left,#000_45%,transparent)] [mask-image:linear-gradient(to_left,#000_45%,transparent)]"
          >
            <Image
              src="/assets/treatments/Hair_and_styling.jpg"
              alt=""
              fill
              sizes="(min-width: 1024px) 1px, (min-width: 640px) 55vw, 1px"
              className="ease-luxe object-cover transition-transform duration-1000 group-hover:scale-105 motion-reduce:transition-none"
            />
          </div>
          <Head n="02" label="Behandelingen" />
          <div className="relative mt-10">
            <h3 className="font-serif text-3xl leading-[1.05] text-stone-900 min-[380px]:text-4xl">Behandelingen &amp; prijzen</h3>
            <ul className="mt-5 flex flex-wrap gap-2">
              {categoryTitles.map((title) => (
                <li
                  key={title}
                  className="rounded-full border border-primary/15 bg-white/50 px-3.5 py-1.5 text-sm text-primary/80"
                >
                  {title}
                </li>
              ))}
            </ul>
          </div>
        </Link>

        {/* 03 Portfolio */}
        <Link
          href="/portfolio"
          className={`${TONE.blush} min-h-[19rem] ${NAIL_DESIGNER_ENABLED ? 'lg:col-span-3' : 'lg:col-span-6'} ${FOCUS}`}
        >
          <Head n="03" label="Portfolio" />
          {work.length > 0 && (
            <div
              aria-hidden="true"
              className="pointer-events-none mt-4 grid grid-cols-3 items-end gap-y-1 sm:mt-2 sm:flex sm:justify-center"
            >
              {work.map((cutout, index) => (
                <div
                  key={cutout.src}
                  className={`ease-luxe relative -mx-2 h-32 transition-transform duration-700 motion-reduce:transition-none sm:-mx-3 sm:h-48 sm:flex-1 lg:h-60 ${
                    // Op gsm twee rijen van drie; de zevende foto zou alleen op een rij staan.
                    index > 5 ? 'hidden sm:block' : ''
                  } ${WORK_POSES[index % WORK_POSES.length]}`}
                >
                  {/* Haarfoto's lopen rechts door tot de rand van het beeld: laat ze daar zacht uitvloeien. */}
                  <div
                    className={
                      hairCutouts.includes(cutout)
                        ? 'relative mx-auto aspect-[3/4] h-full [-webkit-mask-image:linear-gradient(to_right,#000_72%,transparent)] [mask-image:linear-gradient(to_right,#000_72%,transparent)]'
                        : 'relative h-full'
                    }
                  >
                    <Image
                      src={cutout.src}
                      alt=""
                      fill
                      sizes="(min-width: 1024px) 14rem, (min-width: 640px) 18vw, 33vw"
                      className={`object-contain object-bottom ${
                        hairCutouts.includes(cutout) ? '' : 'drop-shadow-[0_12px_14px_rgba(60,40,30,0.22)]'
                      }`}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="mt-6 lg:flex lg:items-end lg:justify-between lg:gap-10">
            <h3 className={TITLE}>Ons werk</h3>
            <p className={`${TEXT} max-w-xl`}>
              Nagels en haar: blader door recente resultaten en filter op stijl.
            </p>
          </div>
        </Link>

        {/* 04 Designer: uitgezet via lib/features.ts */}
        {NAIL_DESIGNER_ENABLED && (
        <Link href="/designer" className={`${TONE.champagne} min-h-[19rem] lg:col-span-3 ${FOCUS}`}>
          <Head n="04" label="Nageldesigner" />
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

        {/* 05 Over */}
        <Link href="/over" className={`${TONE.champagne} min-h-[19rem] lg:col-span-3 ${FOCUS}`}>
          <Head n={NAIL_DESIGNER_ENABLED ? '05' : '04'} label="Over" />
          {ownerCutout ? (
            <div
              aria-hidden="true"
              className="ease-luxe pointer-events-none absolute -right-5 top-16 min-[380px]:top-8 aspect-[1100/1971] w-36 min-[380px]:w-44 origin-bottom transition-transform duration-700 group-hover:scale-[1.04] motion-reduce:transition-none sm:-top-4 sm:right-20 sm:w-60 lg:right-2 lg:top-8 lg:w-48 xl:-top-4 xl:right-20 xl:w-60"
            >
              <Image
                src={ownerCutout}
                unoptimized={!ownerCutout.startsWith('/')}
                alt=""
                fill
                sizes="15rem"
                className="object-cover"
              />
            </div>
          ) : (
            <div className="absolute bottom-7 right-7 h-40 w-32 overflow-hidden rounded-2xl ring-1 ring-taupe/30 transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none sm:right-20 sm:h-48 sm:w-40">
              <Image
                src={ownerPhoto}
                unoptimized={!ownerPhoto.startsWith('/')}
                alt=""
                fill
                sizes="10rem"
                className="object-cover"
              />
            </div>
          )}
          <div className="relative mt-10 max-w-[8rem] min-[380px]:max-w-[9.5rem] sm:max-w-[14rem] lg:max-w-[13rem] xl:max-w-[14rem]">
            <h3 className={TITLE}>Over Belise</h3>
            <p className={TEXT}>Maak kennis met de zaak en de persoon erachter.</p>
          </div>
        </Link>

        {/* 06 Contact */}
        <Link href="/contact" className={`${TONE.ivory} lg:col-span-3 ${FOCUS}`}>
          <Head n={NAIL_DESIGNER_ENABLED ? '06' : '05'} label="Contact" />
          <div aria-hidden="true" className="mt-8 flex gap-2 min-[380px]:gap-3">
            {CONTACT_ICONS.map((Icon, index) => (
              <span
                key={index}
                className="ease-luxe flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-dark ring-1 ring-accent/15 transition-transform duration-500 group-hover:-translate-y-1.5 min-[380px]:h-14 min-[380px]:w-14 motion-reduce:transition-none sm:h-20 sm:w-20 lg:h-16 lg:w-16"
                style={{ transitionDelay: `${index * 50}ms` }}
              >
                <Icon size={24} />
              </span>
            ))}
          </div>
          <div className="mt-8">
            <h3 className={TITLE}>Contact &amp; route</h3>
            <p className={TEXT}>
              <span className="block">
                {SALON.address.street}, {SALON.address.postalCity}
              </span>
              <span className="block">{CONTACT.phone}</span>
            </p>
          </div>
        </Link>
      </div>
    </section>
  );
}
