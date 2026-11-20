import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { requireAdmin } from '@/lib/gateway/auth';
import { canonicalSignature, invalidateCatalogCache } from '@/lib/gateway/catalog';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TIERS = ['fast', 'balanced', 'quality', 'vision', 'reasoning'];

/**
 * Admin model catalogue management.
 *
 * The catalogue is what users see and what the gateway serves. An operator
 * can publish a model by hand, rename one, change its tier, or take it out of
 * rotation without touching the providers.
 */
export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) {
    return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  }

  const models = await prisma.gatewayModel.findMany({
    orderBy: [{ sortOrder: 'asc' }, { displayName: 'asc' }],
    include: {
      provider: { select: { id: true, name: true, displayName: true, isEnabled: true } },
    },
  });

  return NextResponse.json({ data: models });
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) {
    return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  }

  let body: {
    slug?: unknown;
    displayName?: unknown;
    description?: unknown;
    providerId?: unknown;
    upstreamModel?: unknown;
    contextWindow?: unknown;
    maxOutputTokens?: unknown;
    inputPricePerMillion?: unknown;
    outputPricePerMillion?: unknown;
    isFree?: unknown;
    isEnabled?: unknown;
    isAutoSelectable?: unknown;
    tier?: unknown;
    capabilities?: unknown;
    sortOrder?: unknown;
  };

  try {
    const raw: unknown = await req.json();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return NextResponse.json({ error: 'The request body must be a JSON object.' }, { status: 400 });
    }
    body = raw as typeof body;
  } catch {
    return NextResponse.json({ error: 'The request body is not valid JSON.' }, { status: 400 });
  }

  const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
  const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
  const providerId = typeof body.providerId === 'string' ? body.providerId.trim() : '';
  const upstreamModel = typeof body.upstreamModel === 'string' ? body.upstreamModel.trim() : '';
  if (!/^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/.test(slug)) {
    return NextResponse.json(
      { error: 'The model id must be 3 to 64 lowercase letters, digits or dashes.' },
      { status: 400 }
    );
  }
  if (!displayName) {
    return NextResponse.json({ error: 'A display name is required.' }, { status: 400 });
  }
  if (!providerId) {
    return NextResponse.json({ error: 'A provider is required.' }, { status: 400 });
  }
  if (!upstreamModel) {
    return NextResponse.json({ error: 'An upstream model id is required.' }, { status: 400 });
  }

  const tier = typeof body.tier === 'string' && body.tier.trim() ? body.tier.trim() : 'balanced';
  if (!TIERS.includes(tier)) {
    return NextResponse.json(
      { error: `Tier must be one of: ${TIERS.join(', ')}.` },
      { status: 400 }
    );
  }

  const contextWindow =
    typeof body.contextWindow === 'number' && Number.isFinite(body.contextWindow) && body.contextWindow >= 1
      ? Math.trunc(body.contextWindow)
      : 128000;
  const maxOutputTokens =
    typeof body.maxOutputTokens === 'number' && Number.isFinite(body.maxOutputTokens) && body.maxOutputTokens >= 1
      ? Math.trunc(body.maxOutputTokens)
      : 4096;
  const inputPricePerMillion =
    typeof body.inputPricePerMillion === 'number' &&
    Number.isFinite(body.inputPricePerMillion) &&
    body.inputPricePerMillion >= 0
      ? body.inputPricePerMillion
      : 0;
  const outputPricePerMillion =
    typeof body.outputPricePerMillion === 'number' &&
    Number.isFinite(body.outputPricePerMillion) &&
    body.outputPricePerMillion >= 0
      ? body.outputPricePerMillion
      : 0;
  const sortOrder =
    typeof body.sortOrder === 'number' && Number.isFinite(body.sortOrder)
      ? Math.trunc(body.sortOrder)
      : 100;

  const provider = await prisma.provider.findUnique({ where: { id: providerId } });
  if (!provider) {
    return NextResponse.json({ error: 'That provider does not exist.' }, { status: 400 });
  }

  const existing = await prisma.gatewayModel.findUnique({ where: { slug } });
  if (existing) {
    return NextResponse.json(
      { error: `A model with the id "${slug}" is already published.` },
      { status: 409 }
    );
  }

  try {
    const model = await prisma.gatewayModel.create({
      data: {
        slug,
        displayName,
        description: typeof body.description === 'string' ? body.description.trim() || null : null,
        providerId,
        upstreamModel,
        // The canonical signature is what the deduplication logic matches on, so
        // a model published by hand is collapsed with the same model discovered
        // from a provider's live list.
        upstreamSignature: canonicalSignature(upstreamModel),
        contextWindow,
        maxOutputTokens,
        inputPricePerMillion,
        outputPricePerMillion,
        isFree: body.isFree !== false,
        isEnabled: body.isEnabled !== false,
        isAutoSelectable: body.isAutoSelectable !== false,
        tier,
        capabilities:
          typeof body.capabilities === 'string' && body.capabilities.trim()
            ? body.capabilities.trim()
            : 'chat',
        sortOrder,
      },
    });

    invalidateCatalogCache();
    return NextResponse.json({ data: model }, { status: 201 });
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === 'P2002') {
      return NextResponse.json(
        { error: `A model with the id "${slug}" is already published.` },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: 'Could not publish model.' }, { status: 500 });
  }
}
