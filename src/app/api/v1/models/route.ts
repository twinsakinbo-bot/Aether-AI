import { NextRequest, NextResponse } from 'next/server';
import { listCatalog } from '@/lib/gateway/catalog';
import { getClientIp, checkRateLimit } from '@/lib/security/rate-limiter';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * The published model list, in OpenAI's `GET /v1/models` shape.
 *
 * A client can point at this URL and get a catalogue of ids it can actually
 * call, rather than the raw provider list.
 *
 * The list does not say which backend serves a model. The providers behind the
 * gateway are the operator's business, and a caller who knows them can route
 * around us. The model id is the contract, and it is enough.
 */
export async function GET(req: NextRequest) {
  const clientIp = getClientIp(req as unknown as Parameters<typeof getClientIp>[0]);
  const rateLimit = checkRateLimit(`models:${clientIp}`, 60, 60_000);

  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: { message: 'Too many requests', type: 'rate_limit_error' } },
      { status: 429 }
    );
  }

  let models: Awaited<ReturnType<typeof listCatalog>> = [];
  try {
    models = await listCatalog();
  } catch {
    return NextResponse.json(
      { error: { message: 'Model catalog temporarily unavailable', type: 'service_unavailable' } },
      { status: 503 }
    );
  }

  const autoEligible = models.filter(
    (model) =>
      model.isAutoSelectable &&
      (model.kind === 'chat' || (model.capabilities || '').includes('chat'))
  );
  const autoContext =
    autoEligible.reduce((max, model) => Math.max(max, model.contextWindow), 0) || 128_000;
  const autoMaxOutput =
    autoEligible.reduce((max, model) => Math.max(max, model.maxOutputTokens), 0) || 8_192;
  const hasFreeAuto = autoEligible.some((model) => model.isFree);

  const autoModelEntry =
    models.length > 0
      ? [
          {
            id: 'auto',
            object: 'model',
            created: Math.floor(Date.now() / 1000),
            owned_by: 'aether',
            aether: {
              name: 'Aether Auto Router',
              description:
                'Automatically routes each request to the best live model based on vision, tool calling, reasoning effort, context, health, and plan access.',
              vendor: 'Aether',
              group: 'Auto',
              tier: 'balanced',
              kind: 'chat',
              capabilities: ['chat', 'vision', 'tools', 'reasoning'],
              context_window: autoContext,
              max_output_tokens: autoMaxOutput,
              input_price_per_million: 0,
              output_price_per_million: 0,
              free: hasFreeAuto,
              virtual: true,
            },
          },
        ]
      : [];

  return NextResponse.json(
    {
      object: 'list',
      data: [
        ...autoModelEntry,
        ...models.map((model) => ({
          id: model.slug,
          object: 'model',
          created: Math.floor(model.createdAt.getTime() / 1000),
          owned_by: 'aether',
          aether: {
            name: model.displayName,
            description: model.description,
            vendor: model.vendor,
            group: model.group,
            tier: model.tier,
            kind: model.kind,
            capabilities: (model.capabilities || '')
              .split(',')
              .map((c) => c.trim())
              .filter(Boolean),
            context_window: model.contextWindow,
            max_output_tokens: model.maxOutputTokens,
            input_price_per_million: model.inputPricePerMillion,
            output_price_per_million: model.outputPricePerMillion,
            free: model.isFree,
          },
        })),
      ],
    },
    {
      headers: { 'Cache-Control': 'public, max-age=300' },
    }
  );
}
