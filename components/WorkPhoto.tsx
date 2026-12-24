import Image from 'next/image';
import type { PortfolioEntry } from '@/lib/portfolio';

/**
 * Eén portfoliofoto die zijn (relatieve) kader vult. Uitgeknipte foto's blijven volledig zichtbaar,
 * gewone foto's worden bijgesneden. Foto's uit Supabase Storage gaan niet door de beeldoptimalisatie.
 */
export default function WorkPhoto({
  entry,
  sizes,
  alt = entry.title,
  priority = false,
  cutoutClassName = 'p-3 sm:p-5',
  className = '',
}: {
  entry: Pick<PortfolioEntry, 'src' | 'title' | 'cutout'>;
  sizes: string;
  alt?: string;
  priority?: boolean;
  /** Ruimte rond een uitgeknipte foto. */
  cutoutClassName?: string;
  className?: string;
}) {
  return (
    <Image
      src={entry.src}
      alt={alt}
      fill
      priority={priority}
      unoptimized={!entry.src.startsWith('/')}
      sizes={sizes}
      draggable={false}
      className={`select-none ${
        entry.cutout
          ? `object-contain drop-shadow-[0_14px_16px_rgba(60,40,30,0.18)] ${cutoutClassName}`
          : 'object-cover'
      } ${className}`}
    />
  );
}
