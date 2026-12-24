/** Onthoudt in dit tabblad naar welk adres net een inlogcode ging. */
const KEY = 'belise:login-code';
const MAX_AGE_MS = 60 * 60 * 1000;

export function rememberPendingLogin(email: string): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ email, at: Date.now() }));
  } catch {
    // Opslag geblokkeerd: het codescherm werkt nog, enkel niet na herladen.
  }
}

export function readPendingLogin(): string | null {
  try {
    const { email, at } = JSON.parse(sessionStorage.getItem(KEY) ?? '{}');
    return typeof email === 'string' && Date.now() - at < MAX_AGE_MS ? email : null;
  } catch {
    return null;
  }
}

export function forgetPendingLogin(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Niets te wissen.
  }
}
