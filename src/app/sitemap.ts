import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/config/site';

export default function sitemap(): MetadataRoute.Sitemap {
  // The public surface of the gateway. The dashboard and the admin area are
  // signed-in pages and are not indexed.
  const routes = [
    '',
    '/models',
    '/code',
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
    url: `${SITE_URL}${r}`,
    lastModified: now,
    changeFrequency: 'weekly',
    priority: r === '' ? 1 : 0.7,
  }));
}