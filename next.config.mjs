/** @type {import('next').NextConfig} */
/** Adres van de database, zodat de browser enkel daarmee (en met de site zelf) mag praten. */
function supabaseOrigins() {
  try {
    const { origin } = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '');
    return { http: origin, ws: origin.replace(/^http/, 'ws') };
  } catch {
    return { http: 'https://*.supabase.co', ws: 'wss://*.supabase.co' };
  }
}
const db = supabaseOrigins();
// Botcontrole bij het inloggen: Cloudflare enkel toelaten als ze aanstaat.
const captcha = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ? ' https://challenges.cloudflare.com' : '';
const isDev = process.env.NODE_ENV === 'development';

// 'unsafe-inline' blijft nodig: Next.js zet eigen inline scripts in vooraf gebouwde pagina's.
// Een nonce zou elke pagina dynamisch maken. De rest beperkt waar gegevens naartoe kunnen.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${captcha}${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${db.http}`,
  "font-src 'self' data:",
  `connect-src 'self' ${db.http} ${db.ws}${isDev ? ' ws:' : ''}`,
  `frame-src https://www.google.com https://maps.google.com${captcha}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: contentSecurityPolicy },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
];

/**
 * Publieke basis-URL van de site.
 * Volgorde: NEXT_PUBLIC_SITE_URL (zelf ingesteld, bv. https://www.belisebeauty.be)
 * → URL (zet Netlify automatisch) of VERCEL_PROJECT_PRODUCTION_URL (zet Vercel automatisch)
 * → vaste terugvaloptie.
 * Wordt bij de build vastgelegd, zodat ook browsercode dezelfde waarde ziet.
 */
const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ||
  process.env.URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`) ||
  'https://belise.netlify.app';

const nextConfig = {
  reactStrictMode: true,
  env: { NEXT_PUBLIC_SITE_URL: siteUrl },
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      { source: '/(admin|account)(.*)', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] },
    ];
  },
};

export default nextConfig;
