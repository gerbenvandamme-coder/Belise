'use client';

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { CAPTCHA_ENABLED } from '@/lib/captcha';
import { needsSecondStep } from '@/lib/admin/mfa';
import Captcha from '@/components/Captcha';
import SecondStepForm from '@/components/admin/SecondStepForm';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, CARD_CLASS, INPUT_CLASS } from '@/lib/admin/ui';

type GuardState = 'checking' | 'signed-out' | 'second-step' | 'offline' | 'allowed';

type AdminGuardProps = {
  children: ReactNode;
};

/**
 * Toont admin-inhoud pas na een controle in de browser: ingelogd én profiles.role = 'admin'.
 * Niet-admins zien nooit admin-data. De echte grens ligt in de RLS-policies van de database.
 */
export default function AdminGuard({ children }: AdminGuardProps) {
  const router = useRouter();
  const [state, setState] = useState<GuardState>('checking');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  // Een bewijs van de botcontrole werkt één keer; een nieuwe key laadt een nieuwe controle.
  const [captchaRound, setCaptchaRound] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function verify() {
      const { data: sessionData } = await supabase.auth.getSession();
      const user = sessionData.session?.user ?? null;
      if (cancelled) return;

      if (!user) {
        setState('signed-out');
        return;
      }

      const { data, error } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle();
      if (cancelled) return;

      if (error || data?.role !== 'admin') {
        router.replace('/account');
        return;
      }

      try {
        const pending = await needsSecondStep();
        if (!cancelled) setState(pending ? 'second-step' : 'allowed');
      } catch {
        // Niet weten of de tweede stap nodig is, mag nooit 'binnen' betekenen.
        // Wie al binnen was, blijft staan: de database bewaakt de gegevens.
        if (!cancelled) setState((current) => (current === 'allowed' ? current : 'offline'));
      }
    }

    verify();
    const { data: listener } = supabase.auth.onAuthStateChange(() => {
      verify();
    });

    return () => {
      cancelled = true;
      listener.subscription.unsubscribe();
    };
  }, [router]);

  async function handleSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (CAPTCHA_ENABLED && !captchaToken) {
      setLoginError('Wacht even tot de controle tegen spam klaar is en probeer het opnieuw.');
      return;
    }
    setSubmitting(true);
    setLoginError(null);

    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
      options: { captchaToken: captchaToken ?? undefined },
    });

    setSubmitting(false);
    setCaptchaToken(null);
    setCaptchaRound((round) => round + 1);
    if (error) {
      setLoginError('Inloggen mislukt. Controleer je e-mailadres en wachtwoord.');
    }
  }

  if (state === 'allowed') {
    return <>{children}</>;
  }

  if (state === 'second-step') {
    return <SecondStepForm onSuccess={() => setState('allowed')} />;
  }

  if (state === 'offline') {
    return (
      <main className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-6">
        <p role="alert" className="text-sm text-primary/80">
          Geen verbinding met de server.
        </p>
        <button type="button" onClick={() => window.location.reload()} className={BUTTON_PRIMARY}>
          Opnieuw proberen
        </button>
      </main>
    );
  }

  if (state === 'checking') {
    return (
      <main className="flex min-h-[60vh] items-center justify-center px-6">
        <p role="status" className="text-sm text-primary/70">
          Even controleren…
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-col justify-center px-6 py-16">
      <form onSubmit={handleSignIn} className={`${CARD_CLASS} space-y-4`}>
        <h1 className="font-serif text-3xl font-normal text-primary">Belise Admin</h1>

        <label className="block text-sm text-primary/80">
          E-mailadres
          <input
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className={`mt-2 ${INPUT_CLASS}`}
          />
        </label>

        <label className="block text-sm text-primary/80">
          Wachtwoord
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className={`mt-2 ${INPUT_CLASS}`}
          />
        </label>

        {loginError && (
          <p role="alert" className="text-sm text-red-700">
            {loginError}
          </p>
        )}

        <Captcha key={captchaRound} onToken={setCaptchaToken} />

        <button type="submit" disabled={submitting} className={`${BUTTON_PRIMARY} w-full`}>
          {submitting ? 'Bezig…' : 'Inloggen'}
        </button>

        {/* Een account via /account heeft geen wachtwoord: die beheerder logt in met een code per mail. */}
        <Link href="/account?next=/admin" className={`${BUTTON_SECONDARY} w-full`}>
          Inloggen met een code per e-mail
        </Link>
      </form>
    </main>
  );
}