/** Publieke sitesleutel van Cloudflare Turnstile. Leeg = geen botcontrole. */
export const CAPTCHA_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? '';
export const CAPTCHA_ENABLED = CAPTCHA_SITE_KEY !== '';
