'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { LayoutGroup, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import PortfolioLightbox from '@/components/PortfolioLightbox';
import WorkPhoto from '@/components/WorkPhoto';
import type { PortfolioCategoryId } from '@/lib/database.types';
import { PORTFOLIO_CATEGORIES, type PortfolioEntry, type PortfolioFrames } from '@/lib/portfolio';

const FOCUS_RING =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

const INSTANT = { duration: 0 } as const;
/** Link vanaf de homepage: /portfolio#foto-<id> opent die foto meteen. */
const PHOTO_HASH = '#foto-';
/** Zachte, effen vlakken achter uitgeknipte foto's. */
const TILE_TONES = ['bg-[#F6EAE3]', 'bg-[#F3E9DC]', 'bg-[#F1DADF]'] as const;

/** Raster met alle foto's van de gekozen categorie. Een tik opent de grote weergave. */
function Grid({
  items,
  framed,
  onOpen,
}: {
  items: readonly PortfolioEntry[];
  framed: boolean;
  onOpen: (id: string) => void;
}) {
  return (
    <ul className="swap-in grid grid-cols-2 gap-x-3 gap-y-6 sm:gap-x-5 sm:gap-y-8 md:grid-cols-3 lg:grid-cols-4">
      {items.map((entry, index) => (
        <li key={entry.id}>
          <button
            type="button"
            onClick={() => onOpen(entry.id)}
            className={`group block w-full rounded-[1.5rem] text-left ${FOCUS_RING}`}
          >
            <span
              className={`relative block aspect-[4/5] overflow-hidden rounded-[1.5rem] ${
                entry.cutout ? TILE_TONES[index % TILE_TONES.length] : 'bg-blush/40'
              }`}
            >
              <WorkPhoto
                entry={entry}
                alt=""
                priority={index < 4}
                sizes="(min-width: 1280px) 18rem, (min-width: 1024px) 23vw, (min-width: 768px) 30vw, 46vw"
                className="ease-luxe transition-transform duration-700 group-hover:scale-[1.04] motion-reduce:transition-none"
              />
              {framed && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-2.5 rounded-[1.1rem] border border-white/80"
                />
              )}
            </span>
            <span className="mt-3 block px-1 text-sm font-medium leading-snug text-primary group-hover:text-accent-dark">
              {entry.title}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export default function PortfolioGallery({
  entries,
  frames,
}: {
  entries: readonly PortfolioEntry[];
  frames: PortfolioFrames;
}) {
  const counts = useMemo(() => {
    const map = new Map<PortfolioCategoryId, number>();
    for (const entry of entries) map.set(entry.categoryId, (map.get(entry.categoryId) ?? 0) + 1);
    return map;
  }, [entries]);

  const firstWithItems =
    PORTFOLIO_CATEGORIES.find((category) => (counts.get(category.id) ?? 0) > 0)?.id ?? 'nails';
  const [categoryId, setCategoryId] = useState<PortfolioCategoryId>(firstWithItems);
  const [tag, setTag] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const reduceMotion = useReducedMotion() ?? false;

  useEffect(() => {
    if (!window.location.hash.startsWith(PHOTO_HASH)) return;
    const id = decodeURIComponent(window.location.hash.slice(PHOTO_HASH.length));
    const entry = entries.find((item) => item.id === id);
    if (!entry) return;
    setCategoryId(entry.categoryId);
    setOpenId(entry.id);
    // Zonder de hash opent de foto niet opnieuw bij verversen.
    window.history.replaceState(null, '', window.location.pathname);
  }, [entries]);

  const inCategory = entries.filter((entry) => entry.categoryId === categoryId);
  const tags = useMemo(
    () =>
      Array.from(new Set(inCategory.flatMap((entry) => entry.tags))).sort((a, b) =>
        a.localeCompare(b, 'nl'),
      ),
    [inCategory],
  );
  const visible = tag ? inCategory.filter((entry) => entry.tags.includes(tag)) : inCategory;
  const openIndex = visible.findIndex((entry) => entry.id === openId);
  const categoryTitle = PORTFOLIO_CATEGORIES.find((c) => c.id === categoryId)?.title ?? '';

  return (
    <div className="mt-10">
      {/* Segmentknop zoals in iOS: de actieve pil schuift mee. */}
      <LayoutGroup>
        <div
          role="tablist"
          aria-label="Categorie"
          className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-full border border-taupe/40 bg-card/70 p-1 backdrop-blur"
        >
          {PORTFOLIO_CATEGORIES.map((category) => {
            const selected = category.id === categoryId;
            return (
              <button
                key={category.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => {
                  setCategoryId(category.id);
                  setTag(null);
                }}
                className={`relative shrink-0 rounded-full px-4 py-2 text-[13px] font-medium transition-colors ${FOCUS_RING} ${
                  selected ? 'text-canvas' : 'text-primary/70 hover:text-primary'
                }`}
              >
                {selected && (
                  <motion.span
                    layoutId="portfolio-pill"
                    transition={reduceMotion ? INSTANT : { type: 'spring', stiffness: 380, damping: 32 }}
                    className="absolute inset-0 rounded-full bg-primary"
                  />
                )}
                <span className="relative">{category.title}</span>
              </button>
            );
          })}
        </div>
      </LayoutGroup>

      {tags.length > 0 && (
        <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Filter op stijl">
          {[null, ...tags].map((value) => {
            const selected = tag === value;
            return (
              <button
                key={value ?? 'alles'}
                type="button"
                aria-pressed={selected}
                onClick={() => setTag(value)}
                className={`rounded-full px-3.5 py-2 text-[13px] transition-colors duration-200 ${FOCUS_RING} ${
                  selected
                    ? 'bg-accent text-white'
                    : 'border border-taupe/50 text-primary/70 hover:border-accent/40 hover:text-accent-dark'
                }`}
              >
                {value ? value.charAt(0).toUpperCase() + value.slice(1) : 'Alles'}
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-8">
        {visible.length > 0 ? (
          <Grid
            key={`${categoryId}-${tag ?? 'all'}`}
            items={visible}
            framed={frames[categoryId]}
            onOpen={setOpenId}
          />
        ) : (
          <div className="mx-auto flex max-w-md flex-col items-center rounded-[1.75rem] border border-dashed border-taupe/60 bg-card/60 px-8 py-14 text-center">
            <span aria-hidden="true" className="h-2 w-2 rotate-45 border border-taupe" />
            <p className="mt-5 font-serif text-2xl text-stone-900">Binnenkort te zien</p>
            <p className="mt-2 text-[14px] leading-relaxed text-primary/65">
              Er staan nog geen foto&apos;s bij {categoryTitle.toLowerCase()}. Volg ondertussen
              @_belise._ op Instagram.
            </p>
          </div>
        )}
      </div>

      <div className="mt-12 flex justify-center">
        <Link
          href={categoryId === 'massage' ? '/booking' : `/booking?category=${categoryId}`}
          className={`inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-[13px] font-medium text-canvas transition-colors hover:bg-accent ${FOCUS_RING}`}
        >
          Boek {categoryTitle.toLowerCase()}
          <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </div>

      {openIndex >= 0 && (
        <PortfolioLightbox
          items={visible}
          index={openIndex}
          onChange={(next) => setOpenId(visible[next].id)}
          onClose={() => setOpenId(null)}
        />
      )}
    </div>
  );
}
