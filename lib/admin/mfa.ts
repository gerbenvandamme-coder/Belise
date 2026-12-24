'use client';

import { supabase } from '@/lib/supabase';

/**
 * Tweestapsverificatie voor beheerders. Zodra er één app gekoppeld is, eist public.is_admin()
 * in de database een sessie met niveau 'aal2'. Deze code regelt enkel het scherm errond.
 */
export type AuthenticatorDevice = { id: string; name: string };

export async function listAuthenticators(): Promise<AuthenticatorDevice[]> {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) throw error;
  return data.totp.map((factor) => ({ id: factor.id, name: factor.friendly_name || 'Toestel' }));
}

/** True als deze sessie de code nog moet ingeven. */
export async function needsSecondStep(): Promise<boolean> {
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) throw error;
  if (data.currentLevel === 'aal2') return false;
  // Aan de server vragen: de sessie in dit toestel kan ouder zijn dan de koppeling.
  return (await listAuthenticators()).length > 0;
}

/** Een code hoort bij één van de gekoppelde toestellen; welk, weet de gebruiker niet altijd. */
export async function verifySecondStep(code: string): Promise<'ok' | 'wrong' | 'too-many'> {
  for (const device of await listAuthenticators()) {
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: device.id, code });
    if (!error) return 'ok';
    if (error.status === 429) return 'too-many';
  }
  return 'wrong';
}

export type Enrollment = { factorId: string; qrCode: string; secret: string };

export async function startEnrollment(name: string): Promise<Enrollment> {
  // Een eerder afgebroken koppeling houdt de naam bezet.
  const { data: existing, error: listError } = await supabase.auth.mfa.listFactors();
  if (listError) throw listError;
  for (const factor of existing.all) {
    if (factor.factor_type === 'totp' && factor.status === 'unverified') {
      await supabase.auth.mfa.unenroll({ factorId: factor.id });
    }
  }

  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: 'totp',
    friendlyName: name,
    issuer: 'Belise',
  });
  if (error) throw error;
  return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
}

export async function finishEnrollment(factorId: string, code: string): Promise<boolean> {
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  return !error;
}

export async function removeAuthenticator(id: string): Promise<void> {
  const { error } = await supabase.auth.mfa.unenroll({ factorId: id });
  if (error) throw error;
}
