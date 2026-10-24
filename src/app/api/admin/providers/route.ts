import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { requireAdmin } from '@/lib/gateway/auth';
import {
  invalidateProviderCache,
  listProviders,
  baseUrlOf,
  sanitizeProviderApiKey,
  encryptProviderKey,
} from '@/lib/gateway/providers';
import { syncCatalog } from '@/lib/gateway/catalog';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Admin provider management.
 *
 * The response never contains a stored API key. A provider that has a key
 * reports `has_api_key: true` instead, so the dashboard can show that a key
 * is configured without the key ever leaving the server again.
 */

const NAME_PATTERN = /^[a-z0-9][a-z0-9_-]{1,48}[a-z0-9]$/;

/** Strips the secret from a provider row before it goes over the wire. */
function redact<T extends { apiKey: string | null }>(provider: T) {
  const { apiKey, ...rest } = provider;
  return { ...rest, hasApiKey: Boolean(apiKey && apiKey.trim()) };
}

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) {
    return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  }

  const providers = await listProviders();
  const counts = await prisma.gatewayModel.groupBy({
    by: ['providerId'],
    _count: { _all: true },
  });
  const modelCountByProvider = new Map(counts.map((c) => [c.providerId, c._count._all]));

  const offeringCounts = await prisma.gatewayOffering.groupBy({
    by: ['providerId'],
    _count: { _all: true },
  });
  const offeringCountByProvider = new Map(offeringCounts.map((c) => [c.providerId, c._count._all]));

  return NextResponse.json({
    data: providers.map((p) => ({
      ...redact(p),
      modelCount: modelCountByProvider.get(p.id) ?? 0,
      offeringCount: offeringCountByProvider.get(p.id) ?? 0,
    })),
  });
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) {
    return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  }

  let body: {
    name?: string;
    displayName?: string;
    type?: string;
    apiUrl?: string;
    model?: string;
    apiKey?: string;
    priority?: number;
    isEnabled?: boolean;
    logoUrl?: string;
  };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'The request body is not valid JSON.' }, { status: 400 });
  }

  const name = (body.name || '').trim().toLowerCase();
  const displayName = (body.displayName || '').trim();
  const apiUrl = (body.apiUrl || '').trim();
  const model = (body.model || '').trim();
  const type = (body.type || 'openai-compatible').trim();
  const keyCheck = sanitizeProviderApiKey(body.apiKey);

  if (!keyCheck.valid) {
    return NextResponse.json(
      { error: keyCheck.error || 'The API key format is not valid.' },
      { status: 400 }
    );
  }
  const apiKey = keyCheck.key ? encryptProviderKey(keyCheck.key) : null;

  if (!NAME_PATTERN.test(name)) {
    return NextResponse.json(
      { error: 'Name must be 3 to 50 characters of lowercase letters, digits, dashes or underscores.' },
      { status: 400 }
    );
  }
  if (!displayName) {
    return NextResponse.json({ error: 'A display name is required.' }, { status: 400 });
  }
  if (!model) {
    return NextResponse.json({ error: 'A default model is required.' }, { status: 400 });
  }
  if (apiUrl && !/^https?:\/\//i.test(apiUrl)) {
    return NextResponse.json(
      { error: 'The API URL must start with http:// or https://' },
      { status: 400 }
    );
  }
  if (!['openai-compatible', 'vercel-gateway'].includes(type)) {
    return NextResponse.json(
      { error: 'Type must be "openai-compatible" or "vercel-gateway".' },
      { status: 400 }
    );
  }

  const existing = await prisma.provider.findUnique({ where: { name } });
  if (existing) {
    return NextResponse.json(
      { error: `A provider named "${name}" already exists.` },
      { status: 409 }
    );
  }

  const priority =
    typeof body.priority === 'number' && Number.isFinite(body.priority)
      ? Math.trunc(body.priority)
      : 100;

  // A provider without an API key cannot authenticate or fetch models.
  // It MUST NOT be enabled at creation time without a key.
  const isEnabled = Boolean(apiKey) && body.isEnabled !== false;

  const provider = await prisma.provider.create({
    data: {
      name,
      displayName,
      type,
      // The base URL is stored, and the endpoints are built from it. A full
      // endpoint is accepted and reduced to its base, so both forms work.
      apiUrl: apiUrl ? baseUrlOf(apiUrl) : null,
      model,
      apiKey: apiKey || null,
      priority,
      isEnabled,
      isSystem: false,
      logoUrl: body.logoUrl?.trim() || null,
    },
  });

  invalidateProviderCache();

  if (provider.isEnabled && apiKey) {
    void syncCatalog().catch((err) => {
      console.warn('[Gateway] Auto-sync after provider creation failed:', (err as Error).message);
    });
  }

  return NextResponse.json(
    {
      data: redact(provider),
      warning: !apiKey
        ? `Provider "${displayName}" was created in a disabled state because no API key was provided. Add an API key and enable it to start discovering and serving models.`
        : undefined,
    },
    { status: 201 }
  );
}
