import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { requireAdmin } from '@/lib/gateway/auth';
import { canonicalSignature, invalidateCatalogCache } from '@/lib/gateway/catalog';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TIERS = ['fast', 'balanced', 'quality', 'vision', 'reasoning'];

/** Update one catalogue entry. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin(req);
  if (!admin) {
    return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  }

  const { id } = await params;

  const existing = await prisma.gatewayModel.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: 'Model not found.' }, { status: 404 });
  }

  let body: Record<string, unknown>;
  try {
    const raw: unknown = await req.json();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return NextResponse.json({ error: 'The request body must be a JSON object.' }, { status: 400 });
    }
    body = raw as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'The request body is not valid JSON.' }, { status: 400 });
  }

  const data: Record<string, unknown> = {};

  if (typeof body.displayName === 'string' && body.displayName.trim()) {
    data.displayName = body.displayName.trim();
  }
  if (body.description !== undefined) {
    data.description = body.description === null ? null : String(body.description).trim() || null;
  }
  if (typeof body.upstreamModel === 'string' && body.upstreamModel.trim()) {
    const nextUpstream = body.upstreamModel.trim();
    data.upstreamModel = nextUpstream;
    data.upstreamSignature = canonicalSignature(nextUpstream);
  }
  if (typeof body.providerId === 'string') {
    const provider = await prisma.provider.findUnique({ where: { id: body.providerId } });
    if (!provider) {
      return NextResponse.json({ error: 'That provider does not exist.' }, { status: 400 });
    }
    data.providerId = body.providerId;
  }
  if (typeof body.tier === 'string') {
    if (!TIERS.includes(body.tier)) {
      return NextResponse.json(
        { error: `Tier must be one of: ${TIERS.join(', ')}.` },
        { status: 400 }
      );
    }
    data.tier = body.tier;
  }
  if (typeof body.capabilities === 'string') {
    data.capabilities = body.capabilities.trim();
  }
  if (typeof body.isEnabled === 'boolean') data.isEnabled = body.isEnabled;
  if (typeof body.isAutoSelectable === 'boolean') data.isAutoSelectable = body.isAutoSelectable;
  if (typeof body.isFree === 'boolean') data.isFree = body.isFree;
  if (body.contextWindow !== undefined) {
    if (typeof body.contextWindow !== 'number' || !Number.isFinite(body.contextWindow) || body.contextWindow < 1) {
      return NextResponse.json({ error: 'contextWindow must be a positive number.' }, { status: 400 });
    }
    data.contextWindow = Math.trunc(body.contextWindow);
  }
  if (body.maxOutputTokens !== undefined) {
    if (typeof body.maxOutputTokens !== 'number' || !Number.isFinite(body.maxOutputTokens) || body.maxOutputTokens < 1) {
      return NextResponse.json({ error: 'maxOutputTokens must be a positive number.' }, { status: 400 });
    }
    data.maxOutputTokens = Math.trunc(body.maxOutputTokens);
  }
  if (body.inputPricePerMillion !== undefined) {
    if (
      typeof body.inputPricePerMillion !== 'number' ||
      !Number.isFinite(body.inputPricePerMillion) ||
      body.inputPricePerMillion < 0
    ) {
      return NextResponse.json({ error: 'inputPricePerMillion must be a non-negative number.' }, { status: 400 });
    }
    data.inputPricePerMillion = body.inputPricePerMillion;
  }
  if (body.outputPricePerMillion !== undefined) {
    if (
      typeof body.outputPricePerMillion !== 'number' ||
      !Number.isFinite(body.outputPricePerMillion) ||
      body.outputPricePerMillion < 0
    ) {
      return NextResponse.json({ error: 'outputPricePerMillion must be a non-negative number.' }, { status: 400 });
    }
    data.outputPricePerMillion = body.outputPricePerMillion;
  }
  if (body.sortOrder !== undefined) {
    if (typeof body.sortOrder !== 'number' || !Number.isFinite(body.sortOrder)) {
      return NextResponse.json({ error: 'sortOrder must be a finite number.' }, { status: 400 });
    }
    data.sortOrder = Math.trunc(body.sortOrder);
  }

  try {
    const model = await prisma.gatewayModel.update({ where: { id }, data });
    invalidateCatalogCache();
    return NextResponse.json({ data: model });
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === 'P2025') {
      return NextResponse.json({ error: 'Model not found.' }, { status: 404 });
    }
    if (code === 'P2002') {
      return NextResponse.json({ error: 'A model with that slug already exists.' }, { status: 409 });
    }
    return NextResponse.json({ error: 'Could not update model.' }, { status: 500 });
  }
}

/** Remove a catalogue entry. */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin(req);
  if (!admin) {
    return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  }

  const { id } = await params;

  const existing = await prisma.gatewayModel.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: 'Model not found.' }, { status: 404 });
  }

  try {
    await prisma.gatewayModel.delete({ where: { id } });
    invalidateCatalogCache();
    return NextResponse.json({ data: { id: existing.id, deleted: true } });
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === 'P2025') {
      return NextResponse.json({ error: 'Model not found.' }, { status: 404 });
    }
    return NextResponse.json({ error: 'Could not delete model.' }, { status: 500 });
  }
}
