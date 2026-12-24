import type { Metadata } from 'next';
import Link from 'next/link';
import PageHeader from '@/components/PageHeader';

export const metadata: Metadata = { title: 'Pagina niet gevonden | Belise Beauty', robots: { index: false } };

const LINKS = [
  { href: '/behandelingen', label: 'Behandelingen en prijzen' },
  { href: '/booking', label: 'Afspraak maken' },
  { href: '/contact', label: 'Contact en route' },
] as const;

export default function NotFound() {
  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-6 pb-24 pt-12 lg:px-8 lg:pt-16">
      <PageHeader eyebrow="Fout 404" title="Deze pagina bestaat niet">
        <p>De link is verouderd of het adres is verkeerd getypt. Hier kun je verder:</p>
      </PageHeader>
      <ul className="mt-8 max-w-md divide-y divide-taupe/40 border-y border-taupe/40">
        {LINKS.map(({ href, label }) => (
          <li key={href}>
            <Link
              href={href}
              className="block py-4 font-serif text-xl text-stone-900 transition-colors hover:text-accent-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
