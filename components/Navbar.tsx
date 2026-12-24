'use client';

import Image from 'next/image';
import { NAIL_DESIGNER_ENABLED } from '@/lib/features';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type MouseEvent } from 'react';
import { Menu, UserRound, X } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

// Elke link gaat naar een eigen pagina. Behandelingen en tarieven staan samen op /behandelingen.
const NAV_LINKS = [
  { label: 'Behandelingen', href: '/behandelingen' },
  { label: 'Portfolio', href: '/portfolio' },
  ...(NAIL_DESIGNER_ENABLED ? [{ label: 'Nageldesigner', href: '/designer' }] : []),
  { label: 'Over', href: '/over' },
  { label: 'Contact', href: '/contact' },
];

const CTA_HREF = '/booking';
const CTA_LABEL = 'Afspraak maken';
const ACCOUNT_HREF = '/account';

const FOCUS_RING =
  'focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent';

// Mobiel menu: paneel schuift in 280ms naar beneden (ease-out expo) en sluit in 200ms.
// De items lopen daarna in een cascade: eerste item na 40ms, daarna +30ms per item.
// Laatste item (CTA) start na 190ms en duurt 220ms, dus het hele menu staat binnen ~410ms.
const ITEM_STAGGER_START_MS = 40;
const ITEM_STAGGER_STEP_MS = 30;

const PANEL_BASE =
  'absolute inset-x-0 top-full max-h-[calc(100dvh-5.5rem)] origin-top overflow-y-auto border-t border-taupe/30 bg-card shadow-lg transition-[transform,opacity,visibility] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:translate-y-0 lg:hidden';
const PANEL_OPEN = 'visible translate-y-0 opacity-100 duration-[280ms]';
const PANEL_CLOSED = 'pointer-events-none invisible -translate-y-5 opacity-0 duration-200';

const ITEM_BASE =
  'transition-[transform,opacity] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:translate-y-0';
const ITEM_OPEN = 'translate-y-0 opacity-100 duration-[220ms]';
const ITEM_CLOSED = 'translate-y-2.5 opacity-0 duration-150';

// Menu en kruisje draaien in elkaar over, even snel als het paneel.
const ICON_BASE =
  'absolute inset-0 transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none';

export default function Navbar() {
  const [isOpen, setIsOpen] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const pathname = usePathname();

  // Toont of de bezoeker ingelogd is (icoon met stip, label 'Mijn account').
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    supabase.auth.getSession().then(({ data }) => setSignedIn(Boolean(data.session)));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setSignedIn(Boolean(session));
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const accountLabel = signedIn ? 'Mijn account' : 'Inloggen of registreren';

  const closeMenu = () => setIsOpen(false);

  // Logo: op de homepage zacht naar boven scrollen, elders naar de homepage.
  const handleLogoClick = (event: MouseEvent<HTMLAnchorElement>) => {
    closeMenu();
    if (pathname !== '/') return;
    event.preventDefault();
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
    if (window.location.hash) window.history.replaceState(null, '', '/');
  };
  const isActive = (href: string) => pathname === href || pathname?.startsWith(`${href}/`);

  // Alleen bij openen een vertraging; bij sluiten verdwijnt alles meteen samen met het paneel.
  const itemStyle = (index: number) => ({
    transitionDelay: isOpen ? `${ITEM_STAGGER_START_MS + index * ITEM_STAGGER_STEP_MS}ms` : '0ms',
  });
  const itemState = isOpen ? ITEM_OPEN : ITEM_CLOSED;

  return (
    <header className="sticky top-0 z-50 bg-canvas/80 backdrop-blur-md">
      <div
        aria-hidden="true"
        className="h-px bg-gradient-to-r from-transparent via-accent/70 to-transparent"
      />
      <nav
        className="mx-auto flex h-20 max-w-7xl items-center justify-between px-6 lg:px-8"
        aria-label="Hoofdnavigatie"
      >
        <Link
          href="/"
          onClick={handleLogoClick}
          aria-label="Belise, naar boven"
          className={`group flex items-center gap-2.5 ${FOCUS_RING}`}
        >
          <Image
            src="/brand/belise-wordmark.png"
            alt="Belise"
            width={463}
            height={162}
            priority
            className="h-8 w-auto sm:h-9"
          />
          <span
            aria-hidden="true"
            className="mt-2 h-1.5 w-1.5 rounded-full bg-accent transition-[transform,box-shadow] duration-300 ease-out group-hover:scale-125 group-hover:shadow-[0_0_8px_3px_rgba(176,58,91,0.55)] group-focus-visible:shadow-[0_0_8px_3px_rgba(176,58,91,0.55)] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
          />
        </Link>

        <ul className="hidden items-center gap-7 lg:flex">
          {NAV_LINKS.map((link) => {
            const active = isActive(link.href);
            return (
              <li key={link.href}>
                <Link
                  href={link.href}
                  aria-current={active ? 'page' : undefined}
                  className={`relative text-sm font-medium tracking-wide transition-colors after:absolute after:inset-x-0 after:-bottom-1.5 after:h-px after:origin-left after:bg-accent after:transition-transform after:duration-200 hover:text-accent-dark hover:after:scale-x-100 motion-reduce:transition-none motion-reduce:after:transition-none ${FOCUS_RING} ${
                    active
                      ? 'text-accent-dark after:scale-x-100'
                      : 'text-primary/80 after:scale-x-0'
                  }`}
                >
                  {link.label}
                </Link>
              </li>
            );
          })}
        </ul>

        <div className="flex items-center gap-2 sm:gap-3">
          <Link
            href={ACCOUNT_HREF}
            aria-label={accountLabel}
            title={accountLabel}
            aria-current={isActive(ACCOUNT_HREF) ? 'page' : undefined}
            className={`relative inline-flex h-10 w-10 items-center justify-center rounded-full border transition-colors duration-200 ${FOCUS_RING} ${
              isActive(ACCOUNT_HREF)
                ? 'border-accent/40 bg-accent-soft text-accent-dark'
                : 'border-taupe/50 text-primary/80 hover:border-accent/40 hover:bg-accent-soft hover:text-accent-dark'
            }`}
          >
            <UserRound size={18} aria-hidden="true" />
            {signedIn && (
              <span
                aria-hidden="true"
                className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-accent ring-2 ring-canvas"
              />
            )}
          </Link>

          <Link
            href={CTA_HREF}
            className="hidden rounded-full bg-primary px-6 py-2.5 text-sm font-medium text-canvas shadow-sm transition-all duration-200 hover:bg-accent hover:shadow-md active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 lg:inline-flex"
          >
            {CTA_LABEL}
          </Link>

          <button
            type="button"
            onClick={() => setIsOpen((open) => !open)}
            aria-expanded={isOpen}
            aria-controls="mobile-menu"
            aria-label={isOpen ? 'Menu sluiten' : 'Menu openen'}
            className="inline-flex h-11 w-11 items-center justify-center rounded-full text-primary transition-colors hover:bg-accent-soft lg:hidden"
          >
            <span aria-hidden="true" className="relative block h-[22px] w-[22px]">
              <Menu
                size={22}
                className={`${ICON_BASE} ${isOpen ? 'rotate-45 opacity-0' : 'rotate-0 opacity-100'}`}
              />
              <X
                size={22}
                className={`${ICON_BASE} ${isOpen ? 'rotate-0 opacity-100' : '-rotate-45 opacity-0'}`}
              />
            </span>
          </button>
        </div>
      </nav>

      <div
        id="mobile-menu"
        className={`${PANEL_BASE} ${isOpen ? PANEL_OPEN : PANEL_CLOSED}`}
        style={{ willChange: 'transform, opacity' }}
      >
        <ul className="flex flex-col px-6 py-2">
          {NAV_LINKS.map((link, index) => {
            const active = isActive(link.href);
            return (
              <li
                key={link.href}
                style={itemStyle(index)}
                className={`border-b border-taupe/20 last:border-b-0 ${ITEM_BASE} ${itemState}`}
              >
                <Link
                  href={link.href}
                  onClick={closeMenu}
                  aria-current={active ? 'page' : undefined}
                  className={`block py-4 text-base font-medium transition-colors hover:text-accent ${
                    active ? 'text-accent-dark' : 'text-primary'
                  }`}
                >
                  {link.label}
                </Link>
              </li>
            );
          })}
        </ul>
        <div
          style={itemStyle(NAV_LINKS.length)}
          className={`flex flex-col gap-3 px-6 pb-6 ${ITEM_BASE} ${itemState}`}
        >
          <Link
            href={ACCOUNT_HREF}
            onClick={closeMenu}
            className="flex w-full items-center justify-center gap-2 rounded-full border border-taupe/60 px-6 py-3 text-sm font-medium text-primary transition-colors hover:bg-accent-soft"
          >
            <UserRound size={16} aria-hidden="true" />
            {signedIn ? 'Mijn account' : 'Inloggen / registreren'}
          </Link>
          <Link
            href={CTA_HREF}
            onClick={closeMenu}
            className="flex w-full items-center justify-center rounded-full bg-primary px-6 py-3 text-sm font-medium text-canvas shadow-sm transition-transform active:scale-[0.97]"
          >
            {CTA_LABEL}
          </Link>
        </div>
      </div>
      <div aria-hidden="true" className="hairline h-px" />
    </header>
  );
}