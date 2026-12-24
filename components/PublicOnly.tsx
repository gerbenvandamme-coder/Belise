'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';

/** Toont publieke onderdelen (menu, footer, achtergrond) overal behalve in het beheerpaneel. */
export default function PublicOnly({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (pathname === '/admin' || pathname?.startsWith('/admin/')) return null;
  return <>{children}</>;
}
