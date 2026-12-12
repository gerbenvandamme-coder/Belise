/** @type {import('next').NextConfig} */
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
];

/**
 * Publieke basis-URL van de site.
 * Volgorde: NEXT_PUBLIC_SITE_URL (zelf ingesteld, bv. https://www.belise.be)
 * → URL (zet Netlify automatisch: het hoofddomein van de site)
 * → vaste terugvaloptie.
 * Wordt bij de build vastgelegd, zodat ook browsercode dezelfde waarde ziet.
 */
const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL || process.env.URL || 'https://belise.netlify.app';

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
