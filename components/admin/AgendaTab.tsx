'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, MessageCircle, Phone, Plus } from 'lucide-react';
import MoveBooking from '@/components/admin/MoveBooking';
import NewBooking from '@/components/admin/NewBooking';
import PhotoThumbs from '@/components/admin/PhotoThumbs';
import { useToast } from '@/components/admin/Toast';
import { describeDesign, parseDesign } from '@/lib/bookings/design';
import { getSalonNow } from '@/lib/bookings/availability';
import { supabase } from '@/lib/supabase';
import { contactOf, mailClient } from '@/lib/admin/bookings';
import type { AdminProfileRow, BookingRow, BookingStatus, TimeBlockRow } from '@/lib/database.types';
import {
  BOOKING_STATUS_LABELS,
  addDays,
  formatEuro,
  formatRelativeDate,
  formatTime,
  internationalPhone,
  parseTreatments,
} from '@/lib/admin/format';
import { adminHref, goToAfterSave } from '@/lib/admin/nav';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, CARD_CLASS, FOCUS_RING } from '@/lib/admin/ui';

type Filter = 'today' | 'requests' | 'upcoming' | 'finish' | 'date';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'today', label: 'Vandaag' },
  { id: 'requests', label: 'Aanvragen' },
  { id: 'upcoming', label: 'Aankomend' },
  { id: 'finish', label: 'Af te ronden' },
  { id: 'date', label: 'Kies datum' },
];

const EMPTY_TEXT: Record<Filter, string> = {
  today: 'Vandaag staan er geen afspraken.',
  requests: 'Geen openstaande aanvragen. Alles is beantwoord.',
  upcoming: 'Er staan geen afspraken gepland.',
  finish: 'Alles is afgerond.',
  date: 'Geen afspraken op deze dag.',
};

const STATUS_BADGE: Record<BookingStatus, string> = {
  pending: 'bg-amber-100 text-amber-900',
  confirmed: 'bg-emerald-100 text-emerald-900',
  completed: 'bg-stone-200 text-stone-800',
  cancelled: 'bg-stone-200 text-stone-800',
  no_show: 'bg-red-100 text-red-900',
};

const SAVED_TEXT: Record<BookingStatus, string> = {
  pending: 'Terug op "In afwachting" gezet.',
  confirmed: 'Afspraak bevestigd.',
  completed: 'Afspraak afgerond.',
  cancelled: 'Afspraak geannuleerd.',
  no_show: 'Genoteerd als no-show.',
};

const NEW_PREFIX = 'nieuw';

const CHANGED_TEXT =
  'Deze afspraak is intussen gewijzigd, bijvoorbeeld door de klant. De agenda is vernieuwd; kijk even na.';
const SLOT_TAKEN_TEXT =
  'Dit uur is intussen ingenomen door een andere afspraak. Spreek met de klant een nieuw moment af.';

type AgendaData = {
  key: string;
  bookings: BookingRow[];
  profiles: Record<string, AdminProfileRow>;
  /** Geblokkeerde uren, enkel als de lijst één dag toont. */
  blocks: TimeBlockRow[];
};

type Counts = { requests: number; finish: number };

/** Is de afspraak al begonnen? Pas dan zijn 'Afgerond' en 'No-show' zinvol. */
function hasStarted(booking: BookingRow): boolean {
  const now = getSalonNow();
  if (booking.booking_date !== now.dateKey) return booking.booking_date < now.dateKey;
  const [hours, minutes] = booking.start_time.split(':').map(Number);
  return hours * 60 + minutes <= now.minutes;
}

/** Adres van het formulier 'Nieuwe afspraak', eventueel met een klant die al gekozen is. */
export function newBookingHref(clientId?: string): string {
  return adminHref('agenda', clientId ? `${NEW_PREFIX}-${clientId}` : NEW_PREFIX);
}

export default function AgendaTab({ detail }: { detail: string | null }) {
  const toast = useToast();
  const today = getSalonNow().dateKey;
  const [filter, setFilter] = useState<Filter>('today');
  const [selectedDate, setSelectedDate] = useState(today);
  const [data, setData] = useState<AgendaData | null>(null);
  const [counts, setCounts] = useState<Counts>({ requests: 0, finish: 0 });
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showCancelled, setShowCancelled] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const reload = useCallback(() => setReloadToken((token) => token + 1), []);
  const viewKey = filter === 'date' ? `date-${selectedDate}` : filter;

  // De agenda staat vaak de hele dag open op een gsm: vernieuw zodra ze weer in beeld komt.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') reload();
    };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [reload]);

  useEffect(() => {
    let cancelled = false;
    const head = () => supabase.from('bookings').select('id', { count: 'exact', head: true });

    Promise.all([
      head().eq('status', 'pending').gte('booking_date', today),
      head().in('status', ['pending', 'confirmed']).lt('booking_date', today),
    ]).then(([requests, finish]) => {
      if (!cancelled) setCounts({ requests: requests.count ?? 0, finish: finish.count ?? 0 });
    });
    return () => {
      cancelled = true;
    };
  }, [today, reloadToken]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const base = supabase.from('bookings').select('*');
      const filtered =
        filter === 'today'
          ? base.eq('booking_date', today)
          : filter === 'requests'
            ? base.eq('status', 'pending').gte('booking_date', today)
            : filter === 'upcoming'
              ? base.gte('booking_date', today)
              : filter === 'finish'
                ? base.in('status', ['pending', 'confirmed']).lt('booking_date', today)
                : base.eq('booking_date', selectedDate);

      const day = filter === 'today' ? today : filter === 'date' ? selectedDate : null;
      const [{ data: rows, error: bookingError }, blockResult] = await Promise.all([
        filtered
          .order('booking_date', { ascending: true })
          .order('start_time', { ascending: true }),
        day
          ? supabase
              .from('time_blocks')
              .select('*')
              .or(`specific_date.eq.${day},day_of_week.eq.${new Date(`${day}T12:00:00`).getDay()}`)
              .order('start_time', { ascending: true })
          : null,
      ]);
      if (cancelled) return;
      if (bookingError) {
        setError('Afspraken laden mislukt. Controleer je internetverbinding.');
        return;
      }

      const bookings = rows ?? [];
      const clientIds = [
        ...new Set(
          bookings.map((booking) => booking.client_id).filter((id): id is string => id !== null),
        ),
      ];

      let profiles: Record<string, AdminProfileRow> = {};
      if (clientIds.length > 0) {
        const { data: profileRows, error: profileError } = await supabase
          .from('admin_profiles')
          .select('*')
          .in('id', clientIds);
        if (cancelled) return;
        if (profileError) {
          setError('Klantgegevens laden mislukt. Controleer je internetverbinding.');
          return;
        }
        profiles = Object.fromEntries(
          (profileRows ?? []).map((profile): [string, AdminProfileRow] => [profile.id, profile]),
        );
      }

      setError(null);
      setData({ key: viewKey, bookings, profiles, blocks: blockResult?.data ?? [] });
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [filter, selectedDate, today, viewKey, reloadToken]);

  // Toon nooit de afspraken van de vorige filter onder de nieuwe.
  const current = data?.key === viewKey ? data : null;
  const cancelledCount = (current?.bookings ?? []).filter((b) => b.status === 'cancelled').length;

  const groups = useMemo(() => {
    const byDate = new Map<string, BookingRow[]>();
    for (const booking of current?.bookings ?? []) {
      if (booking.status === 'cancelled' && !showCancelled) continue;
      const list = byDate.get(booking.booking_date) ?? [];
      list.push(booking);
      byDate.set(booking.booking_date, list);
    }
    return [...byDate.entries()];
  }, [current, showCancelled]);

  const profiles = current?.profiles ?? {};

  /** Overlapt deze afspraak met een andere actieve afspraak op dezelfde dag? Bij een fout: null. */
  async function overlaps(booking: BookingRow): Promise<boolean | null> {
    const { data: rows, error: overlapError } = await supabase
      .from('bookings')
      .select('id')
      .eq('booking_date', booking.booking_date)
      .in('status', ['pending', 'confirmed'])
      .neq('id', booking.id)
      .lt('start_time', booking.end_time)
      .gt('end_time', booking.start_time)
      .limit(1);
    return overlapError ? null : (rows ?? []).length > 0;
  }

  async function setStatus(booking: BookingRow, status: BookingStatus, undoing = false) {
    setBusyId(booking.id);
    const reactivates =
      booking.status === 'cancelled' && (status === 'pending' || status === 'confirmed');
    if (reactivates) {
      const taken = await overlaps(booking);
      if (taken !== false) {
        setBusyId(null);
        toast(taken ? SLOT_TAKEN_TEXT : 'Status opslaan mislukt. Probeer opnieuw.', { tone: 'error' });
        return;
      }
    }

    // Wie annuleerde, bepaalt welke mail de klant krijgt.
    const cancelledBySalon = status === 'cancelled';
    // Enkel wijzigen als de status nog is wat op het scherm staat. Annuleerde de klant intussen
    // zelf, dan mag een tik op 'Bevestigen' die annulering niet ongedaan maken.
    const { data: changed, error: updateError } = await supabase
      .from('bookings')
      .update({
        status,
        cancelled_by: cancelledBySalon ? 'salon' : null,
        cancelled_at: cancelledBySalon ? new Date().toISOString() : null,
      })
      .eq('id', booking.id)
      .eq('status', booking.status)
      .select('id');

    if (updateError || !changed || changed.length === 0) {
      setBusyId(null);
      toast(
        !updateError
          ? CHANGED_TEXT
          : updateError.message.includes('SLOT_TAKEN')
            ? SLOT_TAKEN_TEXT
            : 'Status opslaan mislukt. Probeer opnieuw.',
        { tone: 'error' },
      );
      if (!updateError) reload();
      return;
    }

    let message = SAVED_TEXT[status];
    let mailFailed = false;
    if (!undoing && (status === 'confirmed' || status === 'cancelled') && !hasStarted(booking)) {
      const profile = booking.client_id ? profiles[booking.client_id] : undefined;
      const mail = await mailClient(
        booking.id,
        status === 'confirmed' ? 'confirmed' : 'salon_cancelled',
        contactOf(booking, profile).email,
      );
      mailFailed = mail.failed;
      message = `${message} ${mail.text}`.trim();
    }

    setBusyId(null);
    // Ongedaan maken kan enkel als er geen mail vertrok.
    const canUndo = !undoing && (status === 'completed' || status === 'no_show');
    toast(message, {
      tone: mailFailed ? 'error' : 'info',
      action: canUndo
        ? {
            label: 'Ongedaan maken',
            run: () => void setStatus({ ...booking, status }, booking.status, true),
          }
        : undefined,
    });
    reload();
  }

  async function eraseGuest(booking: BookingRow) {
    setBusyId(booking.id);
    const { error: eraseError } = await supabase.rpc('admin_erase_guest', { p_booking_id: booking.id });
    setBusyId(null);
    if (eraseError) {
      toast(
        eraseError.message.includes('GUEST_HAS_OPEN_BOOKING')
          ? 'Deze klant heeft nog een geplande afspraak. Annuleer die eerst of rond ze af.'
          : 'Wissen mislukt. Probeer opnieuw.',
        { tone: 'error' },
      );
      return;
    }
    toast('Naam, nummer, mailadres en opmerkingen van deze klant zijn gewist.');
    reload();
  }

  if (detail?.startsWith(NEW_PREFIX)) {
    return (
      <NewBooking
        clientId={detail.slice(NEW_PREFIX.length + 1) || null}
        onCreated={(date) => {
          setSelectedDate(date);
          setFilter(date === today ? 'today' : 'date');
          reload();
          goToAfterSave(adminHref('agenda'));
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      <a href={newBookingHref()} className={`${BUTTON_PRIMARY} w-full gap-2 sm:w-auto`}>
        <Plus size={18} aria-hidden="true" />
        Nieuwe afspraak
      </a>

      <div role="group" aria-label="Toon afspraken" className="flex flex-wrap items-center gap-1.5">
        {FILTERS.map((option) => {
          const count =
            option.id === 'requests' ? counts.requests : option.id === 'finish' ? counts.finish : 0;
          const selected = filter === option.id;
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={selected}
              onClick={() => setFilter(option.id)}
              className={`${selected ? BUTTON_PRIMARY : BUTTON_SECONDARY} gap-1.5 !px-3`}
            >
              {option.label}
              {count > 0 && (
                <span
                  className={`min-w-6 rounded-full px-1.5 py-0.5 text-center text-xs font-semibold ${
                    selected ? 'bg-white text-accent-dark' : 'bg-accent text-white'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {filter === 'date' && (
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Vorige dag"
            onClick={() => setSelectedDate(addDays(selectedDate, -1))}
            className={`${BUTTON_SECONDARY} !px-3`}
          >
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
          <input
            type="date"
            aria-label="Kies een datum"
            required
            value={selectedDate}
            onChange={(event) => event.target.value && setSelectedDate(event.target.value)}
            className={`min-h-12 min-w-0 flex-1 rounded-full border border-taupe/50 bg-card px-4 text-base text-primary sm:flex-none ${FOCUS_RING}`}
          />
          <button
            type="button"
            aria-label="Volgende dag"
            onClick={() => setSelectedDate(addDays(selectedDate, 1))}
            className={`${BUTTON_SECONDARY} !px-3`}
          >
            <ChevronRight size={20} aria-hidden="true" />
          </button>
        </div>
      )}

      {error && (
        <div role="alert" className="space-y-3">
          <p className="text-sm text-red-700">{error}</p>
          <button type="button" onClick={reload} className={BUTTON_SECONDARY}>
            Opnieuw proberen
          </button>
        </div>
      )}
      {current === null && !error && (
        <p role="status" className="text-sm text-primary/70">
          Agenda laden…
        </p>
      )}
      {current !== null && current.blocks.length > 0 && (
        <p className="text-sm text-primary/80">
          Geblokkeerd:{' '}
          {current.blocks
            .map(
              (block) =>
                `${formatTime(block.start_time)}–${formatTime(block.end_time)}${block.note ? ` (${block.note})` : ''}`,
            )
            .join(', ')}
        </p>
      )}
      {current !== null && groups.length === 0 && (
        <div className={`${CARD_CLASS} space-y-4`}>
          <p className="text-primary/80">{EMPTY_TEXT[filter]}</p>
          {filter === 'today' && (
            <button type="button" onClick={() => setFilter('upcoming')} className={BUTTON_SECONDARY}>
              Bekijk aankomende afspraken
            </button>
          )}
        </div>
      )}

      {groups.map(([date, bookings]) => (
        <section key={date} aria-labelledby={`day-${date}`} className="space-y-3">
          <h2 id={`day-${date}`} className="font-medium text-primary first-letter:uppercase">
            {formatRelativeDate(date, today)}
            <span className="font-normal text-primary/65">
              {' '}
              · {bookings.length} {bookings.length === 1 ? 'afspraak' : 'afspraken'}
            </span>
          </h2>
          <ul className="space-y-4">
            {bookings.map((booking) => (
              <li key={booking.id}>
                <BookingCard
                  key={`${booking.status}-${booking.booking_date}-${booking.start_time}`}
                  booking={booking}
                  profile={booking.client_id ? profiles[booking.client_id] : undefined}
                  busy={busyId === booking.id}
                  onStatus={(target, status) => void setStatus(target, status)}
                  onMoved={reload}
                  onEraseGuest={(target) => void eraseGuest(target)}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}

      {cancelledCount > 0 && (
        <button
          type="button"
          aria-pressed={showCancelled}
          onClick={() => setShowCancelled((value) => !value)}
          className={`min-h-12 text-sm text-primary/80 underline underline-offset-4 ${FOCUS_RING}`}
        >
          {showCancelled
            ? 'Verberg geannuleerde afspraken'
            : `Toon ook ${cancelledCount} geannuleerde ${cancelledCount === 1 ? 'afspraak' : 'afspraken'}`}
        </button>
      )}
    </div>
  );
}

type BookingCardProps = {
  booking: BookingRow;
  profile: AdminProfileRow | undefined;
  busy: boolean;
  onStatus: (booking: BookingRow, status: BookingStatus) => void;
  onMoved: () => void;
  onEraseGuest: (booking: BookingRow) => void;
};

function BookingCard({
  booking,
  profile,
  busy,
  onStatus,
  onMoved,
  onEraseGuest,
}: BookingCardProps) {
  const [moving, setMoving] = useState(false);
  const [confirmErase, setConfirmErase] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const treatments = parseTreatments(booking.treatments);
  const hasAllergy = Boolean(profile?.allergies && profile.allergy_consent_at);
  const { name, phone, email } = contactOf(booking, profile);
  const photoPaths = [booking.reference_now_path, booking.inspiration_path];
  const hasPhotos = photoPaths.some(Boolean);
  const parsedDesign = parseDesign(booking.nail_design);
  const nailDesign = parsedDesign.ok ? parsedDesign.design : null;
  const started = hasStarted(booking);
  const isOpen = booking.status === 'pending' || booking.status === 'confirmed';

  return (
    <article
      className={`${CARD_CLASS} space-y-4 ${booking.status === 'cancelled' ? 'bg-canvas shadow-none' : ''}`}
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-serif text-2xl text-primary">
          {formatTime(booking.start_time)} – {formatTime(booking.end_time)}
        </p>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${STATUS_BADGE[booking.status]}`}>
          {BOOKING_STATUS_LABELS[booking.status]}
          {booking.status === 'cancelled' && booking.cancelled_by === 'client' ? ' door klant' : ''}
        </span>
      </header>

      <div>
        {profile ? (
          <a
            href={adminHref('klanten', profile.id)}
            className={`inline-flex min-h-12 items-center font-medium text-primary underline decoration-taupe underline-offset-4 hover:decoration-accent ${FOCUS_RING}`}
          >
            {profile.full_name}
          </a>
        ) : (
          <p className="font-medium text-primary">
            {name}
            {booking.guest_name && (
              <span className="ml-2 rounded-full bg-taupe/30 px-2 py-0.5 text-xs font-medium text-primary">
                Zonder account
              </span>
            )}
          </p>
        )}
        {profile && profile.no_show_count > 0 && (
          <span className="ml-2 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-800">
            {profile.no_show_count}× no-show
          </span>
        )}
        {phone ? (
          <ContactButtons phone={phone} />
        ) : (
          <p className="text-sm text-primary/65">Geen telefoonnummer bekend</p>
        )}
      </div>

      {hasAllergy && (
        <p className="rounded-2xl bg-red-700 px-4 py-3 text-sm font-semibold text-white">
          Allergie: {profile?.allergies}
        </p>
      )}

      <ul className="space-y-1 text-sm text-primary">
        {treatments.map((treatment, index) => (
          <li key={`${treatment.label}-${index}`} className="flex justify-between gap-4">
            <span>{treatment.label}</span>
            {treatment.priceEuro !== null && <span>{formatEuro(treatment.priceEuro)}</span>}
          </li>
        ))}
        {treatments.length !== 1 && (
          <li className="flex justify-between gap-4 border-t border-taupe/30 pt-1 font-medium">
            <span>Totaal</span>
            <span>{formatEuro(booking.total_price)}</span>
          </li>
        )}
      </ul>

      {booking.client_notes && (
        <p className="rounded-2xl bg-canvas px-4 py-3 text-sm text-primary/85">
          <span className="font-medium">Opmerking:</span> {booking.client_notes}
        </p>
      )}

      {nailDesign && (
        <div className="rounded-2xl bg-canvas p-4 ring-1 ring-taupe/30">
          <p className="flex items-center gap-2 text-sm font-medium text-primary">
            <span
              aria-hidden="true"
              className="h-4 w-4 rounded-full ring-1 ring-primary/15"
              style={{ backgroundColor: nailDesign.baseColor }}
            />
            Nagelontwerp uit de designer
          </p>
          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
            {describeDesign(nailDesign).map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-primary/65">{label}</dt>
                <dd className="text-primary">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {profile && booking.status !== 'cancelled' && (
        <p
          className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${
            profile.photo_consent ? 'bg-accent-soft text-accent-dark' : 'bg-taupe/30 text-primary'
          }`}
        >
          {profile.photo_consent ? "Foto's van het resultaat delen mag" : "Geen foto's van het resultaat delen"}
        </p>
      )}

      {hasPhotos && (
        <div className="space-y-3">
          <PhotoThumbs paths={photoPaths} />
        </div>
      )}

      {moving ? (
        <MoveBooking
          booking={booking}
          email={email}
          onClose={() => setMoving(false)}
          onMoved={onMoved}
        />
      ) : confirmCancel ? (
        <div className="space-y-3 rounded-2xl bg-red-50 p-4 text-sm text-red-900">
          <p>
            Deze afspraak annuleren?{' '}
            {started
              ? ''
              : email
                ? 'De klant krijgt meteen een mail en het uur komt weer vrij om te boeken.'
                : 'Het uur komt weer vrij om te boeken. Er is geen mailadres: laat het de klant zelf weten.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => onStatus(booking, 'cancelled')}
              className={`${BUTTON_PRIMARY} !bg-red-700 hover:!bg-red-800`}
            >
              Ja, annuleren
            </button>
            <button type="button" onClick={() => setConfirmCancel(false)} className={BUTTON_SECONDARY}>
              Afspraak behouden
            </button>
          </div>
        </div>
      ) : (
        <div role="group" aria-label="Status wijzigen" className="flex flex-wrap gap-2">
          {booking.status === 'pending' && !started && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onStatus(booking, 'confirmed')}
              className={`${BUTTON_PRIMARY} flex-1`}
            >
              Bevestigen
            </button>
          )}
          {isOpen && started && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => onStatus(booking, 'completed')}
                className={`${BUTTON_PRIMARY} flex-1`}
              >
                Afgerond
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => onStatus(booking, 'no_show')}
                className={`${BUTTON_SECONDARY} flex-1`}
              >
                No-show
              </button>
            </>
          )}
          {isOpen && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setMoving(true)}
              className={`${BUTTON_SECONDARY} flex-1`}
            >
              Verplaatsen
            </button>
          )}
          {isOpen && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmCancel(true)}
              className={`${BUTTON_SECONDARY} flex-1`}
            >
              Annuleren
            </button>
          )}
          {booking.status === 'cancelled' && booking.cancelled_by === 'client' && (
            <p className="text-sm text-primary/75">
              De klant annuleerde zelf. Wil die toch komen, dan boekt die best opnieuw.
            </p>
          )}
          {!isOpen && booking.cancelled_by !== 'client' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onStatus(booking, 'confirmed')}
              className={`min-h-12 text-sm text-primary/80 underline underline-offset-4 disabled:opacity-50 ${FOCUS_RING}`}
            >
              {booking.status === 'cancelled' ? 'Toch laten doorgaan' : 'Terugzetten naar bevestigd'}
            </button>
          )}
        </div>
      )}

      {booking.guest_name &&
        !isOpen &&
        (confirmErase ? (
          <div className="space-y-3 rounded-2xl bg-red-50 p-4 text-sm text-red-900">
            <p>
              Naam, nummer, mailadres en opmerkingen van {booking.guest_name} wissen, ook bij andere
              afspraken met hetzelfde nummer? Dit kan niet ongedaan gemaakt worden.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => onEraseGuest(booking)}
                className={`${BUTTON_PRIMARY} !bg-red-700 hover:!bg-red-800`}
              >
                Ja, wissen
              </button>
              <button
                type="button"
                onClick={() => setConfirmErase(false)}
                className={BUTTON_SECONDARY}
              >
                Behouden
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmErase(true)}
            className={`min-h-12 text-sm text-primary/80 underline underline-offset-4 ${FOCUS_RING}`}
          >
            Klantgegevens wissen
          </button>
        ))}
    </article>
  );
}

/** Bellen of een WhatsApp openen, met tikvlakken van 48px. */
export function ContactButtons({ phone }: { phone: string }) {
  const number = internationalPhone(phone);
  const link = `inline-flex min-h-12 items-center gap-2 text-sm text-accent-dark underline-offset-4 hover:underline ${FOCUS_RING}`;
  return (
    <div className="flex flex-wrap gap-x-6">
      <a href={`tel:+${number}`} className={link}>
        <Phone aria-hidden="true" className="h-4 w-4" />
        {phone}
      </a>
      <a href={`https://wa.me/${number}`} target="_blank" rel="noopener noreferrer" className={link}>
        <MessageCircle aria-hidden="true" className="h-4 w-4" />
        WhatsApp
      </a>
    </div>
  );
}
