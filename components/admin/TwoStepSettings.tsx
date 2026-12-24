'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  finishEnrollment,
  listAuthenticators,
  removeAuthenticator,
  startEnrollment,
  type AuthenticatorDevice,
  type Enrollment,
} from '@/lib/admin/mfa';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, CARD_CLASS, INPUT_CLASS } from '@/lib/admin/ui';

const LOAD_ERROR = 'De tweede stap kon niet worden geladen. Herlaad de pagina.';

/** Koppelt één of meer authenticator-apps aan het account van de beheerder. */
export default function TwoStepSettings() {
  const [devices, setDevices] = useState<AuthenticatorDevice[] | null>(null);
  const [name, setName] = useState('');
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [code, setCode] = useState('');
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setDevices(await listAuthenticators());
    } catch {
      setError(LOAD_ERROR);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(action: () => Promise<void>, failure: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch {
      setError(failure);
    }
    setBusy(false);
  }

  function handleStart(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      setEnrollment(await startEnrollment(name.trim()));
      setCode('');
    }, 'Koppelen lukt niet. Gebruik een naam die je nog niet hebt gebruikt en probeer het opnieuw.');
  }

  function handleFinish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!enrollment) return;
    void run(async () => {
      if (!(await finishEnrollment(enrollment.factorId, code))) {
        setCode('');
        setError('Deze code klopt niet. Neem de code die nu in de app staat.');
        return;
      }
      setEnrollment(null);
      setName('');
      await load();
    }, 'Geen verbinding met de server. Probeer het opnieuw.');
  }

  function handleRemove(id: string) {
    void run(async () => {
      await removeAuthenticator(id);
      setConfirmId(null);
      await load();
    }, 'Verwijderen is niet gelukt. Probeer het opnieuw.');
  }

  return (
    <section className={`${CARD_CLASS} space-y-4`} aria-labelledby="tweestaps-titel">
      <h2 id="tweestaps-titel" className="font-serif text-xl text-primary">
        Inloggen in twee stappen
      </h2>
      <p className="text-sm text-primary/75">
        Dit paneel toont klantgegevens. Met een code uit een app op je gsm kan niemand binnen die
        enkel je wachtwoord of je mailbox heeft.
      </p>

      {devices && devices.length > 0 && (
        <ul className="divide-y divide-taupe/30">
          {devices.map((device) => (
            <li key={device.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
              <span className="text-sm text-primary">{device.name}</span>
              {confirmId === device.id ? (
                <span className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleRemove(device.id)}
                    className={BUTTON_PRIMARY}
                  >
                    Ja, verwijderen
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmId(null)}
                    className={BUTTON_SECONDARY}
                  >
                    Behouden
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmId(device.id)}
                  className={BUTTON_SECONDARY}
                >
                  Verwijderen
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {devices?.length === 1 && !enrollment && (
        <p className="rounded-2xl bg-accent-soft/60 px-4 py-3 text-sm text-primary/80">
          Koppel nog een tweede toestel, zoals een tablet. Raak je je gsm kwijt, dan kom je daarmee
          nog binnen.
        </p>
      )}

      {devices && !enrollment && (
        <form onSubmit={handleStart} className="flex flex-wrap items-end gap-3">
          <label className="min-w-0 flex-1 text-sm text-primary/80">
            Naam van het toestel
            <input
              type="text"
              required
              maxLength={40}
              placeholder="Gsm Lise"
              value={name}
              onChange={(event) => setName(event.target.value)}
              className={`mt-2 ${INPUT_CLASS}`}
            />
          </label>
          <button type="submit" disabled={busy} className={BUTTON_PRIMARY}>
            {devices.length === 0 ? 'Instellen' : 'Toestel toevoegen'}
          </button>
        </form>
      )}

      {enrollment && (
        <form onSubmit={handleFinish} className="space-y-4">
          <p className="text-sm text-primary/80">
            Scan de code met een authenticator-app, zoals Google Authenticator of Microsoft
            Authenticator. Vul daarna de 6 cijfers uit de app in.
          </p>
          {/* Een data-URL van Supabase; next/image voegt hier niets toe. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={enrollment.qrCode}
            alt="QR-code om te scannen met je authenticator-app"
            width={192}
            height={192}
            className="rounded-2xl bg-white p-2"
          />
          <p className="text-sm text-primary/80">
            Lukt scannen niet? Typ deze sleutel in de app:{' '}
            <code className="select-all break-all font-mono text-primary">{enrollment.secret}</code>
          </p>
          <label className="block text-sm text-primary/80">
            Code uit de app
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              pattern="[0-9]{6}"
              maxLength={6}
              title="6 cijfers"
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
              className={`mt-2 ${INPUT_CLASS}`}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className={BUTTON_PRIMARY}>
              Bevestigen
            </button>
            <button
              type="button"
              onClick={() => {
                setEnrollment(null);
                setError(null);
              }}
              className={BUTTON_SECONDARY}
            >
              Stoppen
            </button>
          </div>
        </form>
      )}

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}
