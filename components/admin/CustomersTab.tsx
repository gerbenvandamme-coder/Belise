'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import DecemberCounter from '@/components/admin/DecemberCounter';
import { ContactButtons, newBookingHref } from '@/components/admin/AgendaTab';
import PhotoThumbs from '@/components/admin/PhotoThumbs';
import Switch from '@/components/admin/Switch';
import { useToast } from '@/components/admin/Toast';
import { eraseClient as eraseClientData } from '@/lib/admin/eraseClient';
import { adminHref, useUnsavedGuard } from '@/lib/admin/nav';
import { DECEMBER_COUNTER_ENABLED } from '@/lib/features';
import { supabase } from '@/lib/supabase';
import {
  BOOKING_STATUS_LABELS,
  formatDate,
  formatEuro,
  formatTime,
  internationalPhone,
  parseTreatments,
  searchable,
} from '@/lib/admin/format';
import {
  BUTTON_PRIMARY,
  BUTTON_SECONDARY,
  CARD_CLASS,
  FOCUS_RING,
  INPUT_CLASS,
  SECTION_LABEL,
} from '@/lib/admin/ui';
import type { AdminProfileRow, BookingRow } from '@/lib/database.types';

export default function CustomersTab({ selectedId }: { selectedId: string | null }) {
  const [profiles, setProfiles] = useState<AdminProfileRow[] | null>(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;

    supabase
      .from('admin_profiles')
      .select('*')
      .order('full_name', { ascending: true })
      .then(({ data, error: loadError }) => {
        if (cancelled) return;
        if (loadError) {
          setError('Klanten laden mislukt.');
          return;
        }
        setError(null);
        setProfiles(data ?? []);
      });

    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  // De beheerder zelf is geen klant.
  const clients = useMemo(
    () => (profiles ?? []).filter((profile) => profile.role === 'client'),
    [profiles],
  );

  const visible = useMemo(() => {
    const words = searchable(query).split(/\s+/).filter(Boolean);
    const isPhone = /^[\d\s+/().-]+$/.test(query.trim());
    const digits = isPhone ? internationalPhone(query) : '';
    return clients.filter((profile) => {
      if (digits) return internationalPhone(profile.phone ?? '').includes(digits);
      const text = searchable(`${profile.full_name} ${profile.email}`);
      return words.every((word) => text.includes(word));
    });
  }, [clients, query]);

  const selected = clients.find((profile) => profile.id === selectedId) ?? null;

  if (selected) {
    return (
      <CustomerDossier
        key={selected.id}
        profile={selected}
        onSaved={() => setReloadToken((token) => token + 1)}
        onDeleted={() => {
          window.location.hash = adminHref('klanten');
          setReloadToken((token) => token + 1);
        }}
      />
    );
  }

  if (selectedId) {
    return (
      <div className="space-y-4">
        <a href={adminHref('klanten')} className={BUTTON_SECONDARY}>
          Terug naar klanten
        </a>
        <p role={error ? 'alert' : 'status'} className="text-sm text-primary/80">
          {error ?? (profiles === null ? 'Klant laden…' : 'Deze klant bestaat niet (meer).')}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {DECEMBER_COUNTER_ENABLED && <DecemberCounter profiles={profiles} />}

      <label className="block text-sm text-primary/80">
        Zoek op naam, e-mail of telefoon
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className={`mt-2 ${INPUT_CLASS}`}
        />
      </label>

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {profiles === null && !error && <p className="text-sm text-primary/70">Klanten laden…</p>}
      {profiles !== null && visible.length === 0 && (
        <p className="text-sm text-primary/80">
          {clients.length === 0
            ? 'Nog geen klanten. Wie een account maakt op de site, verschijnt hier vanzelf.'
            : `Geen klant gevonden voor "${query.trim()}".`}
        </p>
      )}
      {visible.length > 0 && (
        <p role="status" className="text-sm text-primary/75">
          {visible.length} {visible.length === 1 ? 'klant' : 'klanten'}
        </p>
      )}

      <ul className="space-y-2">
        {visible.map((profile) => (
          <li key={profile.id}>
            <a
              href={adminHref('klanten', profile.id)}
              className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl border border-taupe/40 bg-card px-4 py-3 text-left hover:bg-canvas ${FOCUS_RING}`}
            >
              <span className="font-medium text-primary">
                {profile.full_name}
                {profile.no_show_count > 0 && (
                  <span className="ml-2 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-800">
                    {profile.no_show_count}× no-show
                  </span>
                )}
                {profile.online_booking_blocked && (
                  <span className="ml-2 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-800">
                    geblokkeerd
                  </span>
                )}
              </span>
              <span className="truncate text-sm text-primary/70">
                {profile.phone ?? profile.email}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

type CustomerDossierProps = {
  profile: AdminProfileRow;
  onSaved: () => void;
  onDeleted: () => void;
};

function CustomerDossier({ profile, onSaved, onDeleted }: CustomerDossierProps) {
  const toast = useToast();
  const [noShows, setNoShows] = useState(profile.no_show_count ?? 0);
  const [photoConsent, setPhotoConsent] = useState(profile.photo_consent === true);
  const [blocked, setBlocked] = useState(profile.online_booking_blocked === true);
  const [flagStatus, setFlagStatus] = useState<string | null>(null);
  const [confirmErase, setConfirmErase] = useState(false);
  const [eraseText, setEraseText] = useState('');
  const [erasing, setErasing] = useState(false);
  const [hairFormula, setHairFormula] = useState(profile.hair_color_formula ?? '');
  const [nailPreferences, setNailPreferences] = useState(profile.nail_preferences ?? '');
  const [internalNotes, setInternalNotes] = useState(profile.internal_notes ?? '');
  const [bookings, setBookings] = useState<BookingRow[] | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const dirty =
    hairFormula.trim() !== (profile.hair_color_formula ?? '') ||
    nailPreferences.trim() !== (profile.nail_preferences ?? '') ||
    internalNotes.trim() !== (profile.internal_notes ?? '');
  useUnsavedGuard(dirty);

  useEffect(() => {
    let cancelled = false;

    supabase
      .from('bookings')
      .select('*')
      .eq('client_id', profile.id)
      .order('booking_date', { ascending: false })
      .order('start_time', { ascending: false })
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          setStatus('Historiek laden mislukt.');
          setBookings([]);
          return;
        }
        setBookings(data ?? []);
      });

    return () => {
      cancelled = true;
    };
  }, [profile.id]);

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setStatus(null);

    const { error } = await supabase
      .from('profiles')
      .update({
        hair_color_formula: hairFormula.trim() || null,
        nail_preferences: nailPreferences.trim() || null,
        internal_notes: internalNotes.trim() || null,
      })
      .eq('id', profile.id);

    setSaving(false);
    if (error) {
      setStatus('Opslaan mislukt. Je tekst staat er nog; probeer opnieuw.');
      return;
    }
    toast('Notities opgeslagen.');
    onSaved();
  }

  async function saveFlags(patch: {
    no_show_count?: number;
    photo_consent?: boolean;
    online_booking_blocked?: boolean;
  }) {
    setFlagStatus(null);
    // Datum en bron van de fototoestemming zet de database zelf.
    const { error } = await supabase.from('profiles').update(patch).eq('id', profile.id);
    if (error) {
      setFlagStatus('Opslaan mislukt. Probeer opnieuw.');
      return false;
    }
    setFlagStatus(
      patch.photo_consent === false
        ? 'Toestemming ingetrokken. Gekoppelde portfoliofoto\'s zijn offline gehaald.'
        : patch.online_booking_blocked === true
          ? 'Geblokkeerd: deze klant kan niet meer online boeken. Bestaande afspraken blijven staan.'
          : 'Opgeslagen.',
    );
    onSaved();
    return true;
  }

  async function changeNoShows(delta: number) {
    const next = Math.max(0, noShows + delta);
    if (next === noShows) return;
    const previous = noShows;
    setNoShows(next);
    if (!(await saveFlags({ no_show_count: next }))) setNoShows(previous);
  }

  async function toggleConsent() {
    const next = !photoConsent;
    setPhotoConsent(next);
    if (!(await saveFlags({ photo_consent: next }))) setPhotoConsent(!next);
  }

  async function toggleBlocked() {
    const next = !blocked;
    setBlocked(next);
    if (!(await saveFlags({ online_booking_blocked: next }))) setBlocked(!next);
  }

  async function eraseClient() {
    setErasing(true);
    setFlagStatus(null);
    try {
      await eraseClientData(profile.id);
    } catch {
      setErasing(false);
      toast('Wissen is niet volledig gelukt. Probeer opnieuw of contacteer de ontwikkelaar.', {
        tone: 'error',
      });
      return;
    }
    toast(`Alle gegevens van ${profile.full_name} zijn gewist.`);
    onDeleted();
  }

  const hasAllergy = Boolean(profile.allergies && profile.allergy_consent_at);

  return (
    <div className="space-y-8">
      <a href={adminHref('klanten')} className={BUTTON_SECONDARY}>
        Terug naar klanten
      </a>

      <section aria-labelledby="contact-heading" className={`${CARD_CLASS} space-y-3`}>
        <h2 id="contact-heading" className={SECTION_LABEL}>
          Contact
        </h2>
        <p className="font-serif text-2xl text-primary">{profile.full_name}</p>
        {profile.phone ? (
          <ContactButtons phone={profile.phone} />
        ) : (
          <p className="text-sm text-primary/70">Geen telefoonnummer bekend</p>
        )}
        <a
          href={`mailto:${profile.email}`}
          className={`inline-flex min-h-12 items-center break-all text-sm text-accent-dark underline-offset-4 hover:underline ${FOCUS_RING}`}
        >
          {profile.email}
        </a>
        <a href={newBookingHref(profile.id)} className={`${BUTTON_PRIMARY} w-full sm:w-auto`}>
          Afspraak inplannen
        </a>
        {hasAllergy && (
          <p className="rounded-2xl bg-red-700 px-4 py-3 text-sm font-semibold text-white">
            Allergie: {profile.allergies}
          </p>
        )}
      </section>

      <section aria-labelledby="flags-heading" className={`${CARD_CLASS} space-y-5`}>
        <h2 id="flags-heading" className={SECTION_LABEL}>
          No-shows, blokkade & fototoestemming
        </h2>

        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="font-medium text-primary">No-shows</p>
            <p className="text-xs text-primary/70">
              Telt automatisch mee als je een afspraak op &quot;No-show&quot; zet.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="No-show eraf"
              onClick={() => void changeNoShows(-1)}
              disabled={noShows === 0}
              className={`h-12 w-12 rounded-full border border-taupe/50 text-lg disabled:opacity-40 ${FOCUS_RING}`}
            >
              −
            </button>
            <span
              className={`min-w-10 text-center font-serif text-2xl ${noShows > 0 ? 'text-red-800' : 'text-primary'}`}
              aria-live="polite"
            >
              {noShows}
            </span>
            <button
              type="button"
              aria-label="No-show erbij"
              onClick={() => void changeNoShows(1)}
              className={`h-12 w-12 rounded-full border border-taupe/50 text-lg ${FOCUS_RING}`}
            >
              +
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-taupe/30 pt-5">
          <div>
            <p className="font-medium text-primary">Online boeken blokkeren</p>
            <p className="text-xs text-primary/70">
              Jij beslist. Geblokkeerde klanten kunnen enkel nog via een bericht een afspraak vragen.
            </p>
          </div>
          <Switch
            checked={blocked}
            label="Online boeken blokkeren" tone="danger"
            onChange={() => void toggleBlocked()}
          />
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-taupe/30 pt-5">
          <div>
            <p className="font-medium text-primary">Fototoestemming</p>
            <p className="text-xs text-primary/70">
              Foto&apos;s van het resultaat mogen in het portfolio en op Instagram.
              {profile.photo_consent_at &&
                ` ${photoConsent ? 'Gegeven' : 'Ingetrokken'} op ${new Date(profile.photo_consent_at).toLocaleDateString('nl-BE')}${
                  profile.photo_consent_by === 'client' ? ' door de klant' : ''
                }${profile.photo_consent_by === 'salon' ? ' door de salon' : ''}.`}{' '}
              Zet dit enkel aan als de klant het jou zelf duidelijk zei.
            </p>
          </div>
          <Switch
            checked={photoConsent}
            label="Fototoestemming"
            onChange={() => void toggleConsent()}
          />
        </div>

        {flagStatus && (
          <p role="status" className="text-sm text-primary/80">
            {flagStatus}
          </p>
        )}
      </section>

      <form onSubmit={handleSave} className={`${CARD_CLASS} space-y-4`}>
        <h2 className={SECTION_LABEL}>Interne salonnotities</h2>
        <p className="text-xs text-primary/70">Alleen zichtbaar voor de salon.</p>

        <label className="block text-sm text-primary/80">
          Haarkleur & verfformule
          <textarea
            rows={3}
            value={hairFormula}
            onChange={(event) => setHairFormula(event.target.value)}
            className={`mt-2 ${INPUT_CLASS}`}
          />
        </label>

        <label className="block text-sm text-primary/80">
          Favoriete nagelproduct / kleur / vorm
          <textarea
            rows={3}
            value={nailPreferences}
            onChange={(event) => setNailPreferences(event.target.value)}
            className={`mt-2 ${INPUT_CLASS}`}
          />
        </label>

        <label className="block text-sm text-primary/80">
          Algemene interne opmerkingen
          <textarea
            rows={4}
            value={internalNotes}
            onChange={(event) => setInternalNotes(event.target.value)}
            className={`mt-2 ${INPUT_CLASS}`}
          />
        </label>

        {status && (
          <p role="status" className="text-sm text-primary/80">
            {status}
          </p>
        )}

        <button type="submit" disabled={saving || !dirty} className={`${BUTTON_PRIMARY} w-full`}>
          {saving ? 'Opslaan…' : dirty ? 'Notities opslaan' : 'Alles is opgeslagen'}
        </button>
      </form>

      <section aria-labelledby="history-heading" className="space-y-3">
        <h2 id="history-heading" className={SECTION_LABEL}>
          Behandelhistoriek
        </h2>
        {bookings === null && <p className="text-sm text-primary/70">Historiek laden…</p>}
        {bookings !== null && bookings.length === 0 && (
          <p className="text-sm text-primary/70">Nog geen afspraken.</p>
        )}
        <ul className="space-y-3">
          {(bookings ?? []).map((booking) => (
            <li key={booking.id} className="space-y-2 rounded-2xl bg-canvas p-4">
              <p className="text-sm font-medium text-primary">
                {formatDate(booking.booking_date)} · {formatTime(booking.start_time)} –{' '}
                {formatTime(booking.end_time)}
              </p>
              <p className="text-xs uppercase tracking-widest text-primary/70">
                {BOOKING_STATUS_LABELS[booking.status]}
              </p>
              <ul className="text-sm text-primary/80">
                {parseTreatments(booking.treatments).map((treatment, index) => (
                  <li key={`${treatment.label}-${index}`}>{treatment.label}</li>
                ))}
              </ul>
              <p className="text-sm text-primary">{formatEuro(booking.total_price)}</p>
              <PhotoThumbs paths={[booking.reference_now_path, booking.inspiration_path]} />
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="erase-heading" className="space-y-3 rounded-[1.75rem] border border-red-200 p-5">
        <h2 id="erase-heading" className={SECTION_LABEL}>
          Alle gegevens wissen
        </h2>
        <p className="text-sm leading-relaxed text-primary/75">
          Wist het account, alle afspraken, geüploade foto&apos;s en gekoppelde portfoliofoto&apos;s
          van {profile.full_name}. Dit kan niet ongedaan gemaakt worden. Gebruik dit als een klant
          vraagt om vergeten te worden (AVG).
        </p>
        {confirmErase ? (
          <div className="space-y-3">
            <label className="block text-sm text-primary/80">
              Typ WISSEN om te bevestigen
              <input
                value={eraseText}
                onChange={(event) => setEraseText(event.target.value)}
                autoComplete="off"
                className={`mt-2 ${INPUT_CLASS}`}
              />
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={eraseText.trim().toUpperCase() !== 'WISSEN' || erasing}
                onClick={() => void eraseClient()}
                className={`${BUTTON_PRIMARY} flex-1 bg-red-800 hover:bg-red-900 disabled:opacity-50`}
              >
                {erasing ? 'Bezig met wissen…' : 'Definitief wissen'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmErase(false);
                  setEraseText('');
                }}
                className={BUTTON_SECONDARY}
              >
                Annuleren
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmErase(true)}
            className={`${BUTTON_SECONDARY} w-full text-red-800`}
          >
            Gegevens van deze klant wissen
          </button>
        )}
      </section>
    </div>
  );
}