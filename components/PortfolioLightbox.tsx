'use client';

import { useEffect, useRef, useState, type KeyboardEvent, type TouchEvent } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronLeft, ChevronRight, X } from 'lucide-react';
import WorkPhoto from '@/components/WorkPhoto';
import { saveInspiration } from '@/lib/inspirationHandoff';
import type { PortfolioEntry } from '@/lib/portfolio';

const FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const ROUND = `flex h-11 w-11 items-center justify-center rounded-full bg-card/90 text-primary shadow-sm transition-colors hover:bg-accent-soft hover:text-accent-dark ${FOCUS}`;
const SWIPE_PX = 48;

/** Grote weergave van één foto, met vorige/volgende en een directe weg naar boeken. */
export default function PortfolioLightbox({
  items,
  index,
  onChange,
  onClose,
}: {
  items: readonly PortfolioEntry[];
  index: number;
  onChange: (index: number) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const entry = items[index];

  // showModal houdt de focus binnen het venster en sluit met Escape.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const opener = document.activeElement;
    if (!dialog.open) dialog.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
      dialog.close();
      // Terug naar de foto waarop getikt werd: het venster is dan al uit de pagina verdwenen.
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, []);

  const [photoMotion, setPhotoMotion] = useState('');
  const move = (delta: number) => {
    setPhotoMotion(delta > 0 ? 'slide-next' : 'slide-prev');
    onChange((index + delta + items.length) % items.length);
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (items.length < 2) return;
    if (event.key === 'ArrowLeft') move(-1);
    if (event.key === 'ArrowRight') move(1);
  };

  const handleTouchEnd = (event: TouchEvent) => {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start || items.length < 2) return;
    const dx = event.changedTouches[0].clientX - start.x;
    const dy = event.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy) * 1.5) move(dx < 0 ? 1 : -1);
  };

  return (
    <dialog
      ref={dialogRef}
      aria-label={entry.title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={handleKeyDown}
      className="lightbox-in m-auto w-[calc(100vw-1.5rem)] max-w-4xl overflow-hidden rounded-[1.75rem] bg-card p-0 text-primary shadow-luxe-lg backdrop:bg-[#2b1a14]/60"
    >
      <div className="grid max-h-[calc(100dvh-1.5rem)] md:grid-cols-[1.4fr_1fr]">
        <div
          className="relative h-[min(58dvh,30rem)] overflow-hidden touch-pan-y bg-[#F6EAE3] md:h-[min(80dvh,38rem)]"
          onTouchStart={(event) => {
            touchStart.current = { x: event.touches[0].clientX, y: event.touches[0].clientY };
          }}
          onTouchEnd={handleTouchEnd}
        >
          <div key={entry.id} className={`absolute inset-0 ${photoMotion}`}>
            <WorkPhoto entry={entry} sizes="(min-width: 768px) 34rem, 100vw" cutoutClassName="p-6 sm:p-10" />
          </div>
          {items.length > 1 && (
            <div className="absolute inset-x-3 bottom-3 flex justify-between md:inset-x-4 md:bottom-4">
              <button type="button" onClick={() => move(-1)} aria-label="Vorige foto" className={ROUND}>
                <ChevronLeft size={20} aria-hidden="true" />
              </button>
              <button type="button" onClick={() => move(1)} aria-label="Volgende foto" className={ROUND}>
                <ChevronRight size={20} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-col p-6 sm:p-8 md:justify-end">
          <div aria-live="polite">
            <h2 className="pr-10 font-serif text-3xl leading-[1.08] tracking-[-0.01em] text-stone-900 md:pr-0 lg:text-4xl">
              {entry.title}
            </h2>
            {entry.tags.length > 0 && (
              <p className="mt-3 text-sm text-primary/70">{entry.tags.join(', ')}</p>
            )}
          </div>
          <Link
            href={`/booking?category=${entry.categoryId}`}
            onClick={() => saveInspiration(entry)}
            className={`mt-6 inline-flex items-center justify-center gap-2 rounded-full bg-primary px-6 py-3.5 text-sm font-medium text-canvas transition-colors hover:bg-accent ${FOCUS}`}
          >
            Boek iets als dit
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
          <p className="mt-3 text-[13px] leading-relaxed text-primary/70">
            De foto gaat als voorbeeld mee met je aanvraag.
          </p>
        </div>
      </div>
      <button type="button" onClick={onClose} aria-label="Sluiten" className={`absolute right-3 top-3 md:right-4 md:top-4 ${ROUND}`}>
        <X size={20} aria-hidden="true" />
      </button>
    </dialog>
  );
}
