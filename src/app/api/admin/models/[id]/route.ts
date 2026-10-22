import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { requireAdmin } from '@/lib/gateway/auth';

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
    body = await req.json();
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
    data.upstreamModel = body.upstreamModel.trim();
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
    data.capabilities = body.capabilities;
  }
  if (typeof body.isEnabled === 'boolean') data.isEnabled = body.isEnabled;
  if (typeof body.isAutoSelectable === 'boolean') data.isAutoSelectable = body.isAutoSelectable;
  if (typeof body.isFree === 'boolean') data.isFree = body.isFree;
  if (typeof body.contextWindow === 'number' && Number.isFinite(body.contextWindow)) {
    data.contextWindow = Math.trunc(body.contextWindow);
  }
  if (typeof body.maxOutputTokens === 'number' && Number.isFinite(body.maxOutputTokens)) {
    data.maxOutputTokens = Math.trunc(body.maxOutputTokens);
  }
  if (typeof body.inputPricePerMillion === 'number' && Number.isFinite(body.inputPricePerMillion)) {
    data.inputPricePerMillion = body.inputPricePerMillion;
  }
  if (typeof body.outputPricePerMillion === 'number' && Number.isFinite(body.outputPricePerMillion)) {
    data.outputPricePerMillion = body.outputPricePerMillion;
  }
  if (typeof body.sortOrder === 'number' && Number.isFinite(body.sortOrder)) {
    data.sortOrder = Math.trunc(body.sortOrder);
  }

  const model = await prisma.gatewayModel.update({ where: { id }, data });
  return NextResponse.json({ data: model });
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

  await prisma.gatewayModel.delete({ where: { id } });
  return NextResponse.json({ data: { id: existing.id, deleted: true } });
}
