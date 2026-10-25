import { NextResponse } from 'next/server';
import { listCatalog } from '@/lib/gateway/catalog';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * The models the announcement modal lists.
 *
 * The list comes from the live catalogue, so a model the gateway disables or
 * drops upstream disappears from the modal too, and the counts on the badges
 * match what the API actually serves.
 *
 * The maker is public. The backend that serves a model is not, so this route
 * sends the vendor and never the provider name.
 */
export async function GET() {
  try {
    const catalogue = await listCatalog();

    const free = catalogue.filter((m) => m.isFree);
    const metered = catalogue
      .filter((m) => !m.isFree)
      .sort((a, b) => a.inputPricePerMillion - b.inputPricePerMillion);

    const pick = (m: (typeof catalogue)[number]) => ({
      slug: m.slug,
      name: m.displayName,
      vendor: m.vendor || '',
      tier: m.isFree ? ('free' as const) : ('paid' as const),
      context:
        m.contextWindow >= 1_000_000
          ? `${Number((m.contextWindow / 1_000_000).toFixed(1))}M ctx`
          : `${Math.round(m.contextWindow / 1000)}K ctx`,
      description:
        m.description ||
        `${m.vendor || 'This'} ${m.displayName}, served live through the gateway.`,
    });

    return NextResponse.json(
      {
        models: [...free.slice(0, 4), ...metered.slice(0, 4)].map(pick),
        totalModels: catalogue.length,
        freeModels: free.length,
      },
      {
        // The catalogue changes when a provider changes its list, so a short
        // shared cache is enough and the browser does not wait on the database
        // for a modal.
        headers: { 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300' },
      }
    );
  } catch {
    // The modal is a nicety. If the catalogue cannot be read, the dashboard
    // still opens and the modal simply has nothing to show.
    return NextResponse.json(
      { models: [], totalModels: 0, freeModels: 0 },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
