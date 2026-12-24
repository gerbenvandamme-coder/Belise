'use client';

import { useState, type FormEvent } from 'react';
import { supabase } from '@/lib/supabase';

const FOCUS_RING =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

type LoginCodeFormProps = {
  email: string;
  onSuccess: () => void;
};

/** Ruilt de code uit de mail in voor een sessie. Werkt ook als de mail op een ander toestel opent. */
export default function LoginCodeForm({ email, onSuccess }: LoginCodeFormProps) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (code.length < 6) {
      setError('Vul de volledige code uit de mail in.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const { error: verifyError } = await supabase.auth.verifyOtp({
        email,
        token: code,
        type: 'email',
      });
      if (!verifyError) {
        onSuccess();
        return;
      }
      setError(
        verifyError.status === 429
          ? 'Te veel pogingen. Wacht een paar minuten en probeer het opnieuw.'
          : 'Deze code klopt niet of is verlopen. Kijk de code na of vraag een nieuwe aan.',
      );
    } catch {
      setError('Geen verbinding met de server. Probeer het opnieuw.');
    }
    setBusy(false);
  }

  return (
    <form onSubmit={handleSubmit} className="mt-8 w-full space-y-4 text-left">
      <label className="block text-sm font-medium text-primary">
        Code uit de mail
        <input
          name="code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          required
          autoFocus
          // De lengte (6 tot 10 cijfers) is een instelling in Supabase.
          maxLength={14}
          value={code}
          onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 10))}
          aria-invalid={error !== null}
          aria-describedby={error ? 'code-error' : undefined}
          className={`mt-2 w-full rounded-2xl border border-taupe/50 bg-canvas px-4 py-3 text-center text-2xl tabular-nums tracking-[0.3em] text-primary ${FOCUS_RING}`}
        />
      </label>
      {error && (
        <p id="code-error" role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        className={`inline-flex w-full items-center justify-center rounded-full bg-accent px-6 py-3.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-accent-dark disabled:cursor-not-allowed disabled:bg-accent/40 motion-reduce:transition-none ${FOCUS_RING}`}
      >
        {busy ? 'Even controleren...' : 'Inloggen'}
      </button>
    </form>
  );
}
