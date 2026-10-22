import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { requireAdmin } from '@/lib/gateway/auth';
import { canonicalSignature } from '@/lib/gateway/catalog';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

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
    slug?: string;
    displayName?: string;
    description?: string | null;
    providerId?: string;
    upstreamModel?: string;
    contextWindow?: number;
    maxOutputTokens?: number;
    inputPricePerMillion?: number;
    outputPricePerMillion?: number;
    isFree?: boolean;
    isEnabled?: boolean;
    isAutoSelectable?: boolean;
    tier?: string;
    capabilities?: string;
    sortOrder?: number;
  };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'The request body is not valid JSON.' }, { status: 400 });
  }

  const slug = (body.slug || '').trim().toLowerCase();
  const displayName = (body.displayName || '').trim();
  const providerId = (body.providerId || '').trim();
  const upstreamModel = (body.upstreamModel || '').trim();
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

  const model = await prisma.gatewayModel.create({
    data: {
      slug,
      displayName,
      description: body.description?.trim() || null,
      providerId,
      upstreamModel,
      // The canonical signature is what the deduplication logic matches on, so
      // a model published by hand is collapsed with the same model discovered
      // from a provider's live list.
      upstreamSignature: canonicalSignature(upstreamModel),
      contextWindow: typeof body.contextWindow === 'number' ? body.contextWindow : 128000,
      maxOutputTokens: typeof body.maxOutputTokens === 'number' ? body.maxOutputTokens : 4096,
      inputPricePerMillion:
        typeof body.inputPricePerMillion === 'number' ? body.inputPricePerMillion : 0,
      outputPricePerMillion:
        typeof body.outputPricePerMillion === 'number' ? body.outputPricePerMillion : 0,
      isFree: body.isFree !== false,
      isEnabled: body.isEnabled !== false,
      isAutoSelectable: body.isAutoSelectable !== false,
      tier: body.tier || 'balanced',
      capabilities: body.capabilities || 'chat',
      sortOrder: typeof body.sortOrder === 'number' ? body.sortOrder : 100,
    },
  });

  return NextResponse.json({ data: model }, { status: 201 });
}
