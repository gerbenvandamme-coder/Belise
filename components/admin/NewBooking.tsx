'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import MomentPicker from '@/components/admin/MomentPicker';
import { useToast } from '@/components/admin/Toast';
import { fromMinutes, mailClient, priceOf, readLengthPricing } from '@/lib/admin/bookings';
import { formatDate, formatEuro, internationalPhone, searchable } from '@/lib/admin/format';
import { adminHref, useUnsavedGuard } from '@/lib/admin/nav';
import {
  BUTTON_PRIMARY,
  BUTTON_SECONDARY,
  CARD_CLASS,
  FOCUS_RING,
  INPUT_CLASS,
  SECTION_LABEL,
} from '@/lib/admin/ui';
import { getSalonNow } from '@/lib/bookings/availability';
import type { AdminProfileRow, ServiceRow } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';
import {
  LENGTH_LABELS,
  LENGTH_OPTIONS,
  TREATMENT_CATEGORIES,
  type LengthOption,
} from '@/lib/treatments';

const MAX_TREATMENTS = 8;
const MAX_MATCHES = 6;

type Chosen = { id: string; length: LengthOption | null };
type Guest = { name: string; phone: string; email: string };

type NewBookingProps = {
  /** Klant die al gekozen is, bijvoorbeeld vanuit de klantenfiche. */
  clientId: string | null;
  onCreated: (date: string) => void;
};

/** De salon plant zelf een afspraak in, voor een klant met of zonder account. */
export default function NewBooking({ clientId, onCreated }: NewBookingProps) {
  const toast = useToast();
  const [clients, setClients] = useState<AdminProfileRow[] | null>(null);
  const [services, setServices] = useState<ServiceRow[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  const [guestMode, setGuestMode] = useState(false);
  const [selectedClient, setSelectedClient] = useState<string | null>(clientId);
  const [query, setQuery] = useState('');
  const [guest, setGuest] = useState<Guest>({ name: '', phone: '', email: '' });
  const [chosen, setChosen] = useState<Chosen[]>([]);
  /** Leeg = de duur uit de tarieven. */
  const [ownDuration, setOwnDuration] = useState('');
  const [moment, setMoment] = useState({ date: getSalonNow().dateKey, time: '' });
  const [notes, setNotes] = useState('');
  const [sendMail, setSendMail] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const [done, setDone] = useState(false);

  useUnsavedGuard(!done && (chosen.length > 0 || guest.name.trim() !== '' || notes.trim() !== ''));

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      supabase
        .from('admin_profiles')
        .select('*')
        .eq('role', 'client')
        .order('full_name', { ascending: true }),
      supabase.from('services').select('*').order('sort_order', { ascending: true }),
    ]).then(([clientResult, serviceResult]) => {
      if (cancelled) return;
      if (clientResult.error || serviceResult.error) {
        setLoadFailed(true);
        return;
      }
      setClients(clientResult.data ?? []);
      setServices(serviceResult.data ?? []);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Een melding hoort bij wat er stond toen ze verscheen.
  useEffect(() => setError(null), [chosen, moment, guest, guestMode, selectedClient, ownDuration]);

  const client = clients?.find((profile) => profile.id === selectedClient) ?? null;
  const matches = useMemo(() => {
    const words = searchable(query).split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];
    const digits = /^[\d\s+/().-]+$/.test(query.trim()) ? internationalPhone(query) : '';
    return (clients ?? []).filter((profile) => {
      if (digits) return internationalPhone(profile.phone ?? '').includes(digits);
      const text = searchable(`${profile.full_name} ${profile.email}`);
      return words.every((word) => text.includes(word));
    });
  }, [clients, query]);

  const lines = chosen.flatMap((item) => {
    const service = services?.find((row) => row.id === item.id);
    return service ? [{ ...item, service, priced: priceOf(service, item.length) }] : [];
  });
  const lengthMissing = lines.some((line) => line.priced === null);
  const listMinutes = lines.reduce((sum, line) => sum + (line.priced?.minutes ?? 0), 0);
  const total = lines.reduce((sum, line) => sum + (line.priced?.price ?? 0), 0);
  const parsedDuration = Number(ownDuration);
  const durationValid =
    ownDuration === '' ||
    (Number.isInteger(parsedDuration) && parsedDuration >= 5 && parsedDuration <= 720);
  const duration = ownDuration !== '' && durationValid ? parsedDuration : listMinutes;
  const email = guestMode ? guest.email.trim() : (client?.email ?? '');

  // Een andere duur kan een gekozen uur doen overlappen: laat opnieuw kiezen.
  function changeTreatments(next: Chosen[]) {
    setChosen(next);
    setOwnDuration('');
    setMoment((previous) => ({ ...previous, time: '' }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problem =
      !guestMode && !client
        ? 'Kies een klant, of kies "Zonder account".'
        : guestMode && !guest.name.trim()
          ? 'Vul de naam van de klant in.'
          : lines.length === 0
            ? 'Kies minstens één behandeling.'
            : lengthMissing
              ? 'Kies een haarlengte bij elke haarbehandeling.'
              : !durationValid || duration < 5
                ? 'De duur moet tussen 5 en 720 minuten liggen.'
                : !moment.time
                  ? 'Kies een uur.'
                  : null;
    setError(problem);
    if (problem) return;

    setSaving(true);
    const { data: booking, error: saveError } = await supabase.rpc('admin_create_booking', {
      p_client_id: guestMode ? null : selectedClient,
      p_guest_name: guestMode ? guest.name : null,
      p_guest_phone: guestMode ? guest.phone : null,
      p_guest_email: guestMode ? guest.email : null,
      p_date: moment.date,
      p_start_time: moment.time,
      p_duration_min: ownDuration === '' ? null : duration,
      p_treatments: lines.map((line) => ({ id: line.id, length: line.length })),
      p_notes: notes,
    });
    if (saveError || !booking) {
      setSaving(false);
      setError(
        saveError?.message.includes('SLOT_TAKEN')
          ? 'Op dit uur staat intussen een andere afspraak. Kies een ander uur.'
          : 'Inplannen mislukt. Alles wat je invulde, staat er nog; probeer opnieuw.',
      );
      setRefreshToken((token) => token + 1);
      return;
    }

    const planned = `Afspraak ingepland op ${formatDate(moment.date)} om ${moment.time}.`;
    // Voor een afspraak die al begonnen is, heeft een bevestiging geen zin.
    const now = getSalonNow();
    const future =
      moment.date > now.dateKey || fromMinutes(now.minutes) < moment.time;
    const mail =
      email && sendMail && future ? await mailClient(booking.id, 'confirmed', email) : null;
    setDone(true);
    toast(mail ? `${planned} ${mail.text}`.trim() : planned, {
      tone: mail?.failed ? 'error' : 'info',
    });
    onCreated(moment.date);
  }

  if (loadFailed) {
    return (
      <p role="alert" className="text-sm text-red-700">
        Klanten en behandelingen laden mislukt. Herlaad de pagina.
      </p>
    );
  }
  if (!clients || !services) {
    return (
      <p role="status" className="text-sm text-primary/70">
        Klanten en behandelingen laden…
      </p>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      <a href={adminHref('agenda')} className={BUTTON_SECONDARY}>
        Terug naar agenda
      </a>

      <section aria-labelledby="new-client" className={`${CARD_CLASS} space-y-4`}>
        <h2 id="new-client" className={SECTION_LABEL}>
          Klant
        </h2>
        <div role="group" aria-label="Soort klant" className="grid grid-cols-2 gap-2">
          <button
            type="button"
            aria-pressed={!guestMode}
            onClick={() => setGuestMode(false)}
            className={`${guestMode ? BUTTON_SECONDARY : BUTTON_PRIMARY} !px-3`}
          >
            Met account
          </button>
          <button
            type="button"
            aria-pressed={guestMode}
            onClick={() => setGuestMode(true)}
            className={`${guestMode ? BUTTON_PRIMARY : BUTTON_SECONDARY} !px-3`}
          >
            Zonder account
          </button>
        </div>

        {!guestMode && client && (
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-canvas py-2 pl-4 pr-2">
            <div className="min-w-0">
              <p className="font-medium text-primary">{client.full_name}</p>
              <p className="truncate text-sm text-primary/75">{client.phone ?? client.email}</p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedClient(null)}
              className={`${BUTTON_SECONDARY} shrink-0`}
            >
              Wijzig
            </button>
          </div>
        )}
        {!guestMode && !client && (
          <div className="space-y-2">
            <label className="block text-sm text-primary/80">
              Zoek op naam, e-mail of telefoon
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className={`mt-2 ${INPUT_CLASS}`}
              />
            </label>
            {query.trim() && matches.length === 0 && (
              <p className="text-sm text-primary/80">
                Geen klant gevonden. Kies &quot;Zonder account&quot; om naam en nummer te noteren.
              </p>
            )}
            <ul className="space-y-2">
              {matches.slice(0, MAX_MATCHES).map((profile) => (
                <li key={profile.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedClient(profile.id)}
                    className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl border border-taupe/40 px-4 py-2 text-left hover:bg-canvas ${FOCUS_RING}`}
                  >
                    <span className="font-medium text-primary">{profile.full_name}</span>
                    <span className="truncate text-sm text-primary/75">
                      {profile.phone ?? profile.email}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {matches.length > MAX_MATCHES && (
              <p className="text-sm text-primary/75">
                Nog {matches.length - MAX_MATCHES} andere. Typ verder om te verfijnen.
              </p>
            )}
          </div>
        )}

        {guestMode && (
          <div className="space-y-3">
            <label className="block text-sm text-primary/80">
              Naam
              <input
                type="text"
                maxLength={120}
                autoComplete="off"
                value={guest.name}
                onChange={(event) => setGuest({ ...guest, name: event.target.value })}
                className={`mt-2 ${INPUT_CLASS}`}
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm text-primary/80">
                Telefoon
                <input
                  type="tel"
                  maxLength={40}
                  autoComplete="off"
                  value={guest.phone}
                  onChange={(event) => setGuest({ ...guest, phone: event.target.value })}
                  className={`mt-2 ${INPUT_CLASS}`}
                />
              </label>
              <label className="block text-sm text-primary/80">
                E-mail (optioneel, voor de bevestiging)
                <input
                  type="email"
                  maxLength={200}
                  autoComplete="off"
                  value={guest.email}
                  onChange={(event) => setGuest({ ...guest, email: event.target.value })}
                  className={`mt-2 ${INPUT_CLASS}`}
                />
              </label>
            </div>
          </div>
        )}
      </section>

      <section aria-labelledby="new-treatments" className={`${CARD_CLASS} space-y-4`}>
        <h2 id="new-treatments" className={SECTION_LABEL}>
          Behandelingen
        </h2>
        {lines.length > 0 && (
          <ul className="divide-y divide-taupe/30">
            {lines.map((line) => (
              <li key={line.id} className="space-y-2 py-2">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="font-medium text-primary">{line.service.title}</p>
                    <p className="text-sm text-primary/75">
                      {line.priced
                        ? `${formatEuro(line.priced.price)} · ${line.priced.minutes} min`
                        : 'Kies een haarlengte'}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={`${line.service.title} weghalen`}
                    onClick={() => changeTreatments(chosen.filter((item) => item.id !== line.id))}
                    className={`inline-flex min-h-12 min-w-12 items-center justify-center rounded-full text-primary/75 hover:bg-canvas ${FOCUS_RING}`}
                  >
                    <X size={20} aria-hidden="true" />
                  </button>
                </div>
                {readLengthPricing(line.service.length_pricing) && (
                  <div
                    role="group"
                    aria-label={`Haarlengte voor ${line.service.title}`}
                    className="grid grid-cols-3 gap-2"
                  >
                    {LENGTH_OPTIONS.map((length) => (
                      <button
                        key={length}
                        type="button"
                        aria-pressed={line.length === length}
                        onClick={() =>
                          changeTreatments(
                            chosen.map((item) => (item.id === line.id ? { ...item, length } : item)),
                          )
                        }
                        className={`${line.length === length ? BUTTON_PRIMARY : BUTTON_SECONDARY} !px-2`}
                      >
                        {LENGTH_LABELS[length]}
                      </button>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        {chosen.length < MAX_TREATMENTS && (
          <label className="block text-sm text-primary/80">
            {chosen.length === 0 ? 'Kies een behandeling' : 'Nog een behandeling toevoegen'}
            <select
              value=""
              onChange={(event) =>
                changeTreatments([...chosen, { id: event.target.value, length: null }])
              }
              className={`mt-2 ${INPUT_CLASS}`}
            >
              <option value="" disabled>
                Kies…
              </option>
              {TREATMENT_CATEGORIES.map((category) => {
                const options = services.filter(
                  (service) =>
                    service.category_id === category.id &&
                    !chosen.some((item) => item.id === service.id),
                );
                return options.length === 0 ? null : (
                  <optgroup key={category.id} label={category.title}>
                    {options.map((service) => (
                      <option key={service.id} value={service.id}>
                        {service.title}
                        {service.is_active ? '' : ' (verborgen op de website)'}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
          </label>
        )}

        {lines.length > 0 && !lengthMissing && (
          <div className="flex items-end justify-between gap-4 border-t border-taupe/30 pt-4">
            <label className="block text-sm text-primary/80">
              Duur in minuten
              <input
                type="number"
                inputMode="numeric"
                min={5}
                max={720}
                step={5}
                value={ownDuration === '' ? listMinutes : ownDuration}
                onChange={(event) => {
                  setOwnDuration(event.target.value);
                  setMoment((previous) => ({ ...previous, time: '' }));
                }}
                className={`mt-2 ${INPUT_CLASS} max-w-32`}
              />
            </label>
            <p className="pb-3 text-right text-primary">
              Totaal <span className="font-medium">{formatEuro(total)}</span>
            </p>
          </div>
        )}
      </section>

      <section aria-labelledby="new-moment" className={`${CARD_CLASS} space-y-4`}>
        <h2 id="new-moment" className={SECTION_LABEL}>
          Dag en uur
        </h2>
        {lines.length === 0 || lengthMissing || !durationValid || duration < 5 ? (
          <p className="text-sm text-primary/75">
            Kies eerst de behandeling. Dan zie je welke uren lang genoeg vrij zijn.
          </p>
        ) : (
          <MomentPicker
            date={moment.date}
            time={moment.time}
            durationMin={duration}
            onChange={setMoment}
            refreshToken={refreshToken}
          />
        )}
      </section>

      <section aria-labelledby="new-notes" className={`${CARD_CLASS} space-y-4`}>
        <h2 id="new-notes" className={SECTION_LABEL}>
          Opmerking
        </h2>
        <label className="block text-sm text-primary/80">
          Opmerking bij de afspraak (optioneel)
          <textarea
            rows={2}
            maxLength={1000}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            className={`mt-2 ${INPUT_CLASS}`}
          />
          <span className="mt-1 block text-xs text-primary/70">
            Een klant met account kan dit lezen. Noteer hier geen gezondheidsgegevens zoals allergieën.
          </span>
        </label>
        {email && (
          <label className="flex min-h-12 items-center gap-3 text-sm text-primary">
            <input
              type="checkbox"
              checked={sendMail}
              onChange={(event) => setSendMail(event.target.checked)}
              className="h-5 w-5 shrink-0 accent-accent"
            />
            <span className="min-w-0 break-words">Stuur een bevestiging naar {email}</span>
          </label>
        )}
      </section>

      {error && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
      )}
      <button type="submit" disabled={saving} className={`${BUTTON_PRIMARY} w-full`}>
        {saving ? 'Inplannen…' : 'Afspraak inplannen'}
      </button>
    </form>
  );
}
