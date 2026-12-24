'use client';

import { useEffect, useState } from 'react';
import { listAuthenticators } from '@/lib/admin/mfa';
import { adminHref } from '@/lib/admin/nav';

/** Herinnert de beheerder aan de tweede stap zolang er geen toestel gekoppeld is. */
export default function TwoStepNudge() {
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    listAuthenticators()
      .then((devices) => setMissing(devices.length === 0))
      .catch(() => undefined);
  }, []);

  if (!missing) return null;
  return (
    <p className="mt-3 rounded-2xl bg-accent-soft/60 px-4 py-3 text-sm text-primary/80">
      Je account is nog niet extra beveiligd.{' '}
      <a href={adminHref('website')} className="font-medium underline underline-offset-4">
        Stel inloggen in twee stappen in
      </a>
      , onderaan bij Website.
    </p>
  );
}
