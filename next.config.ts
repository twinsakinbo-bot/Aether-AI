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

const baseDirectives = [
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
];

const csp = [
  ...baseDirectives,
  "frame-ancestors 'none'",
  ...(isDev ? [] : ['upgrade-insecure-requests']),
].join('; ');

const hyperframesCsp = [
  ...baseDirectives,
  "frame-ancestors 'self'",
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
  env: {
    /**
     * The id of the build, baked into the client bundle.
     *
     * A tab that stays open across a deploy keeps running the JavaScript it
     * was loaded with, and old code can behave differently from new code in a
     * way that matters. The client compares this against the one it recorded
     * and reloads itself when they differ, so a stale tab cannot keep causing
     * the problem it was causing before.
     */
    NEXT_PUBLIC_BUILD_ID: process.env.VERCEL_GIT_COMMIT_SHA || `local-${Date.now()}`,
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
      {
        source: '/video/hyperframes/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: hyperframesCsp },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        ],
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
