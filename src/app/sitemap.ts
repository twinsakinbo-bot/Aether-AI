import type { MetadataRoute } from 'next';

const BASE = process.env.NEXT_PUBLIC_SITE_URL || 'https://obasi-ai.vercel.app';

export default function sitemap(): MetadataRoute.Sitemap {
  const routes = ['', '/chat', '/pricing', '/about', '/contact', '/changelog', '/login', '/legal/terms', '/legal/privacy'];
  const now = new Date();
  return routes.map((r) => ({
    url: `${BASE}${r}`,
    lastModified: now,
    changeFrequency: 'weekly',
    priority: r === '' ? 1 : 0.7,
  }));
}