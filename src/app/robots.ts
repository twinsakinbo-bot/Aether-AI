import type { MetadataRoute } from 'next';

const BASE = process.env.NEXT_PUBLIC_SITE_URL || 'https://obasi-ai.vercel.app';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        // The API is for machines, and the signed-in areas are not for
        // crawlers. The dashboard and the admin area are both behind a
        // session, so neither belongs in an index.
        disallow: ['/api/', '/settings', '/billing', '/dashboard', '/admin', '/chat'],
      },
    ],
    sitemap: `${BASE}/sitemap.xml`,
  };
}