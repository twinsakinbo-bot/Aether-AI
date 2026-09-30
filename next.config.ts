import type { NextConfig } from 'next';
import path from 'path';

/**
 * Security response headers.
 *
 * The app previously sent none of these, so it had no clickjacking protection,
 * no MIME-sniffing protection, and no referrer policy. The CSP is the important
 * one: this app renders model output as markdown, and without `script-src` the
 * browser is the only thing standing between a prompt-injected message and
 * script execution in the user's session.
 *
 * `'unsafe-inline'` is required in script-src because Next.js injects bootstrap
 * scripts, and `'unsafe-eval'` is required in development for React Refresh.
 * Neither is added to the production header set.
 */
const isDev = process.env.NODE_ENV !== 'production';

const csp = [
  "default-src 'self'",
  // Next injects inline bootstrap/hydration scripts.
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  // KaTeX injects inline styles at render time; required for math to display.
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  // Supabase auth + the AI gateway are called from the client.
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://ai-gateway.vercel.sh",
  "media-src 'self' blob: data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ['upgrade-insecure-requests']),
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    // Microphone is required for voice mode; everything else is denied.
    value: 'camera=(), geolocation=(), interest-cohort=(), microphone=(self)',
  },
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains; preload',
  },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: path.join(__dirname),
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
    ];
  },
  experimental: {
    serverActions: {
      bodySizeLimit: '10mb',
    },
  },
};

export default nextConfig;
