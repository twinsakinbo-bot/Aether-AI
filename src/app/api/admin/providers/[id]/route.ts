import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { requireAdmin } from '@/lib/gateway/auth';
import {
  invalidateProviderCache,
  baseUrlOf,
  sanitizeProviderApiKey,
  encryptProviderKey,
  validateProviderApiUrl,
} from '@/lib/gateway/providers';
import { invalidateCatalogCache, syncCatalog } from '@/lib/gateway/catalog';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NAME_PATTERN = /^[a-z0-9][a-z0-9_-]{1,48}[a-z0-9]$/;

function isSafeLogoUrl(url: string): boolean {
  if (url.startsWith('/') && !url.startsWith('//')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function originOfUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    return new URL(raw).origin.toLowerCase();
  } catch {
    return null;
  }
}

function redact<T extends { apiKey: string | null }>(provider: T) {
  const { apiKey, ...rest } = provider;
  return { ...rest, hasApiKey: Boolean(apiKey && apiKey.trim()) };
}

/**
 * Update or delete one provider.
 *
 * The API key is write-only. An empty string leaves the stored key alone, so
 * the dashboard can save a name change without the operator re-entering the
 * secret, and a key can be cleared by sending an explicit null.
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin(req);
  if (!admin) {
    return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  }

  const { id } = await params;

  const existing = await prisma.provider.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: 'Provider not found.' }, { status: 404 });
  }

  let body: {
    displayName?: string;
    type?: string;
    apiUrl?: string | null;
    model?: string;
    apiKey?: string | null;
    priority?: number;
    isEnabled?: boolean;
    name?: string;
    logoUrl?: string | null;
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

  const data: Record<string, unknown> = {};

  if (typeof body.displayName === 'string') {
    const displayName = body.displayName.trim();
    if (!displayName) {
      return NextResponse.json({ error: 'A display name is required.' }, { status: 400 });
    }
    data.displayName = displayName;
  }

  if (typeof body.name === 'string') {
    const name = body.name.trim().toLowerCase();
    if (!NAME_PATTERN.test(name)) {
      return NextResponse.json({ error: 'That provider name is not valid.' }, { status: 400 });
    }
    if (name !== existing.name) {
      const clash = await prisma.provider.findUnique({ where: { name } });
      if (clash) {
        return NextResponse.json(
          { error: `A provider named "${name}" already exists.` },
          { status: 409 }
        );
      }
      data.name = name;
    }
  }

  if (typeof body.type === 'string') {
    if (!['openai-compatible', 'vercel-gateway'].includes(body.type)) {
      return NextResponse.json({ error: 'That provider type is not supported.' }, { status: 400 });
    }
    data.type = body.type;
  }

  let apiUrlOriginChanged = false;
  if (body.apiUrl !== undefined) {
    const apiUrl = body.apiUrl === null ? null : String(body.apiUrl).trim();
    if (apiUrl) {
      const urlCheck = validateProviderApiUrl(apiUrl);
      if (!urlCheck.valid) {
        return NextResponse.json(
          { error: urlCheck.error || 'The API URL is not valid.' },
          { status: 400 }
        );
      }
    }
    const normalizedBase = apiUrl ? baseUrlOf(apiUrl) : null;
    const prevOrigin = originOfUrl(existing.apiUrl);
    const nextOrigin = originOfUrl(normalizedBase);
    if (prevOrigin && nextOrigin && prevOrigin !== nextOrigin) {
      apiUrlOriginChanged = true;
    }
    data.apiUrl = normalizedBase;
  }

  if (typeof body.model === 'string') {
    const model = body.model.trim();
    if (!model) {
      return NextResponse.json({ error: 'A default model is required.' }, { status: 400 });
    }
    data.model = model;
  }

  let shouldSync = false;

  if (body.apiKey !== undefined) {
    if (body.apiKey === null) {
      data.apiKey = null;
      // Clearing the API key must immediately disable the provider,
      // as an unauthenticated provider cannot serve any traffic.
      data.isEnabled = false;
    } else {
      const keyCheck = sanitizeProviderApiKey(body.apiKey);
      if (!keyCheck.valid) {
        return NextResponse.json(
          { error: keyCheck.error || 'The API key format is not valid.' },
          { status: 400 }
        );
      }
      // An empty string means "leave it as it is", not "clear it".
      if (keyCheck.key) {
        data.apiKey = encryptProviderKey(keyCheck.key);
        shouldSync = true;
      }
    }
  }

  // Prevent write-only API key exfiltration by redirecting an existing stored key
  // to a different host origin without re-entering or clearing the key.
  if (apiUrlOriginChanged && existing.apiKey && data.apiKey === undefined) {
    return NextResponse.json(
      {
        error:
          'Changing the provider host requires re-entering the API key (or clearing it) to protect stored credentials.',
      },
      { status: 400 }
    );
  }

  if (typeof body.priority === 'number' && Number.isFinite(body.priority)) {
    data.priority = Math.trunc(body.priority);
  }

  if (body.logoUrl !== undefined) {
    const candidateLogo = body.logoUrl ? String(body.logoUrl).trim() : '';
    if (candidateLogo && !isSafeLogoUrl(candidateLogo)) {
      return NextResponse.json(
        { error: 'Logo URL must be an HTTPS URL or a relative path starting with "/".' },
        { status: 400 }
      );
    }
    data.logoUrl = candidateLogo || null;
  }

  if (typeof body.isEnabled === 'boolean') {
    // If the operator attempts to enable the provider, ensure an API key exists
    if (body.isEnabled) {
      const resultingKey =
        typeof data.apiKey === 'string'
          ? data.apiKey
          : data.apiKey === null
            ? null
            : existing.apiKey;
      if (!resultingKey || !resultingKey.trim()) {
        return NextResponse.json(
          {
            error: `Cannot enable "${existing.displayName}" because it has no API key configured. Please add an API key first.`,
          },
          { status: 400 }
        );
      }
    }
    data.isEnabled = body.isEnabled;
  }

  const provider = await prisma.provider.update({ where: { id }, data });
  invalidateProviderCache();

  // Switching a provider on or off (including clearing its API key) takes effect at once.
  const effectiveEnabled =
    typeof data.isEnabled === 'boolean' ? data.isEnabled : undefined;
  if (typeof effectiveEnabled === 'boolean') {
    await prisma.gatewayModel.updateMany({
      where: { providerId: id },
      data: { isEnabled: effectiveEnabled, isAutoSelectable: effectiveEnabled },
    });
    invalidateCatalogCache();
    if (effectiveEnabled) shouldSync = true;
  }

  if (shouldSync || body.apiUrl !== undefined) {
    void syncCatalog().catch((err) => {
      console.warn('[Gateway] Auto-sync after provider update failed:', (err as Error).message);
    });
  }

  return NextResponse.json({ data: redact(provider) });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin(req);
  if (!admin) {
    return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  }

  const { id } = await params;

  const existing = await prisma.provider.findUnique({
    where: { id },
    select: { id: true, name: true, isSystem: true, _count: { select: { models: true } } },
  });

  if (!existing) {
    return NextResponse.json({ error: 'Provider not found.' }, { status: 404 });
  }

  if (existing.isSystem) {
    return NextResponse.json(
      { error: 'Seeded providers cannot be deleted. Disable it instead.' },
      { status: 400 }
    );
  }

  await prisma.provider.delete({ where: { id } });
  invalidateProviderCache();
  invalidateCatalogCache();

  return NextResponse.json({ data: { id: existing.id, deleted: true } });
}
