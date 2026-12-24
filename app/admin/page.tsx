'use client';

import { useEffect, useState, type ReactNode } from 'react';
import {
  CalendarDays,
  Clock,
  ExternalLink,
  Globe,
  Images,
  ListChecks,
  LogOut,
  Tags,
  Users,
  type LucideIcon,
} from 'lucide-react';
import AgendaTab from '@/components/admin/AgendaTab';
import AvailabilityTab from '@/components/admin/AvailabilityTab';
import CustomersTab from '@/components/admin/CustomersTab';
import PhotoWithdrawalNotice from '@/components/admin/PhotoWithdrawalNotice';
import PortfolioTab from '@/components/admin/PortfolioTab';
import SettingsTab from '@/components/admin/SettingsTab';
import { ToastProvider } from '@/components/admin/Toast';
import SystemStatus from '@/components/admin/SystemStatus';
import TwoStepNudge from '@/components/admin/TwoStepNudge';
import TwoStepSettings from '@/components/admin/TwoStepSettings';
import TodoTab from '@/components/admin/TodoTab';
import WebsiteTab from '@/components/admin/WebsiteTab';
import { FOCUS_RING } from '@/lib/admin/ui';
import { useIsDeveloper } from '@/lib/admin/developer';
import { adminHref, useAdminRoute, type AdminTabId } from '@/lib/admin/nav';
import { runRetentionCleanup } from '@/lib/admin/retention';
import { supabase } from '@/lib/supabase';

// short: label in de onderbalk op mobiel, waar alle tabs naast elkaar staan.
const TABS: { id: AdminTabId; label: string; short: string; icon: LucideIcon }[] = [
  { id: 'agenda', label: 'Agenda', short: 'Agenda', icon: CalendarDays },
  { id: 'beschikbaarheid', label: 'Beschikbaarheid', short: 'Uren', icon: Clock },
  { id: 'klanten', label: 'Klanten', short: 'Klanten', icon: Users },
  { id: 'behandelingen', label: 'Behandelingen & prijzen', short: 'Prijzen', icon: Tags },
  { id: 'portfolio', label: 'Portfolio', short: 'Portfolio', icon: Images },
  { id: 'website', label: 'Website', short: 'Website', icon: Globe },
  { id: 'todo', label: 'To-do', short: 'To-do', icon: ListChecks },
];

const HEADER_LINK = `inline-flex min-h-12 items-center gap-2 rounded-xl px-3 text-sm text-primary/80 hover:bg-canvas ${FOCUS_RING}`;

export default function AdminPage() {
  const route = useAdminRoute();
  const isDeveloper = useIsDeveloper();
  const [cleanupNote, setCleanupNote] = useState<string | null>(null);

  // Bewaartermijnen toepassen (max. één keer per dag). Zie lib/admin/retention.ts.
  useEffect(() => {
    runRetentionCleanup()
      .then((result) => {
        if (!result || (result.photosRemoved === 0 && result.clientsErased === 0)) return;
        setCleanupNote(
          `Automatische opkuis: ${result.photosRemoved} oude boekingsfoto's verwijderd, ${result.clientsErased} inactieve klanten gewist (bewaartermijn verstreken).`,
        );
      })
      .catch(() => undefined);
  }, []);
  // De To-do-lijst is voor de ontwikkelaar, niet voor de eigenares.
  const tabs = isDeveloper ? TABS : TABS.filter((tab) => tab.id !== 'todo');
  const active = tabs.find((tab) => tab.id === route.tab) ?? tabs[0];

  let content: ReactNode;
  if (active.id === 'beschikbaarheid') content = <AvailabilityTab />;
  else if (active.id === 'klanten') content = <CustomersTab selectedId={route.detail} />;
  else if (active.id === 'portfolio') content = <PortfolioTab />;
  else if (active.id === 'behandelingen') content = <SettingsTab />;
  else if (active.id === 'website') {
    content = (
      <div className="space-y-6">
        <WebsiteTab />
        <TwoStepSettings />
        <SystemStatus />
      </div>
    );
  } else if (active.id === 'todo') content = <TodoTab />;
  else content = <AgendaTab detail={route.detail} />;

  return (
    <ToastProvider>
      <header className="sticky top-0 z-40 flex min-h-14 items-center justify-between gap-2 border-b border-taupe/40 bg-card pl-5 pr-2 lg:px-6">
        <p className="font-serif text-lg text-primary">Belise beheer</p>
        <div className="flex items-center">
          <a href="/" target="_blank" rel="noopener" className={HEADER_LINK}>
            <ExternalLink size={16} aria-hidden="true" />
            Website
            <span className="sr-only"> (opent in een nieuw tabblad)</span>
          </a>
          <button type="button" onClick={() => void supabase.auth.signOut()} className={HEADER_LINK}>
            <LogOut size={16} aria-hidden="true" />
            Uitloggen
          </button>
        </div>
      </header>

      <div className="flex flex-1 flex-col lg:flex-row">
        <nav
          aria-label="Adminmenu"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-taupe/40 bg-card pb-[env(safe-area-inset-bottom)] lg:sticky lg:top-14 lg:h-[calc(100vh-3.5rem)] lg:w-64 lg:shrink-0 lg:border-r lg:border-t-0"
        >
          <ul
            className="grid gap-0.5 p-1.5 lg:flex lg:flex-col lg:gap-1 lg:p-4"
            style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const selected = tab.id === active.id;
              return (
                <li key={tab.id}>
                  <a
                    href={adminHref(tab.id)}
                    aria-current={selected ? 'page' : undefined}
                    className={`flex min-h-14 w-full flex-col items-center justify-center gap-1 rounded-2xl px-0.5 text-[11px] font-medium transition-colors motion-reduce:transition-none lg:min-h-12 lg:flex-row lg:justify-start lg:gap-3 lg:px-4 lg:text-left lg:text-sm ${
                      selected ? 'bg-accent-soft text-accent-dark' : 'text-primary/75 hover:bg-canvas'
                    } ${FOCUS_RING}`}
                  >
                    <Icon aria-hidden="true" className="h-5 w-5 shrink-0" />
                    <span className="lg:hidden">{tab.short}</span>
                    <span className="hidden lg:inline">{tab.label}</span>
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>

        <main className="w-full min-w-0 max-w-4xl flex-1 px-5 pb-32 pt-6 lg:px-10 lg:pb-16 lg:pt-8">
          <h1 className="font-serif text-3xl font-normal text-primary">{active.label}</h1>
          {cleanupNote && (
            <p role="status" className="mt-3 rounded-2xl bg-accent-soft/60 px-4 py-3 text-sm text-primary/80">
              {cleanupNote}
            </p>
          )}
          <PhotoWithdrawalNotice />
          {active.id !== 'website' && <TwoStepNudge />}
          <div className="mt-6">{content}</div>
        </main>
      </div>
    </ToastProvider>
  );
}
