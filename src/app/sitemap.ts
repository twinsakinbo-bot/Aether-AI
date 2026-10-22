import type { MetadataRoute } from 'next';

const BASE = process.env.NEXT_PUBLIC_SITE_URL || 'https://obasi-ai.vercel.app';

export default function sitemap(): MetadataRoute.Sitemap {
  // The public surface of the gateway. The dashboard and the admin area are
  // signed-in pages and are not indexed.
  const routes = [
    '',
    '/models',
    '/playground',
    '/docs',
    '/pricing',
    '/about',
    '/contact',
    '/changelog',
    '/login',
    '/legal/terms',
    '/legal/privacy',
  ];
  const now = new Date();
  return routes.map((r) => ({
    url: `${BASE}${r}`,
    lastModified: now,
    changeFrequency: 'weekly',
    priority: r === '' ? 1 : 0.7,
  }));
}