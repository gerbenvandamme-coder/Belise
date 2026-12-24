'use client';

import { useState, type FormEvent } from 'react';
import { supabase } from '@/lib/supabase';
import { verifySecondStep } from '@/lib/admin/mfa';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, CARD_CLASS, INPUT_CLASS } from '@/lib/admin/ui';

/** Tweede stap bij het inloggen: de code uit de authenticator-app. */
export default function SecondStepForm({ onSuccess }: { onSuccess: () => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await verifySecondStep(code);
      if (result === 'ok') {
        onSuccess();
        return;
      }
      setCode('');
      setError(
        result === 'too-many'
          ? 'Te veel pogingen. Wacht een minuut en probeer het opnieuw.'
          : 'Deze code klopt niet. Neem de code die nu in de app staat.',
      );
    } catch {
      setError('Geen verbinding met de server. Probeer het opnieuw.');
    }
    setBusy(false);
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-col justify-center px-6 py-16">
      <form onSubmit={handleSubmit} className={`${CARD_CLASS} space-y-4`}>
        <h1 className="font-serif text-3xl font-normal text-primary">Nog één stap</h1>
        <label className="block text-sm text-primary/80">
          Code uit je authenticator-app
          <input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            required
            pattern="[0-9]{6}"
            maxLength={6}
            title="6 cijfers"
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
            className={`mt-2 ${INPUT_CLASS} text-center tabular-nums tracking-[0.3em]`}
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className={`${BUTTON_PRIMARY} w-full`}>
          {busy ? 'Bezig…' : 'Verder'}
        </button>
        <button
          type="button"
          onClick={() => void supabase.auth.signOut()}
          className={`${BUTTON_SECONDARY} w-full`}
        >
          Uitloggen
        </button>
        <p className="text-sm text-primary/70">
          Toestel kwijt? Gebruik de code van je tweede toestel. Heb je er geen, dan kan wie het
          Supabase-project beheert de tweede stap uitzetten.
        </p>
      </form>
    </main>
  );
}
