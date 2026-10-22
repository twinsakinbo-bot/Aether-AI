import { prisma } from '@/lib/db/prisma';
import { AIProvider, AIResponse, AIStreamChunk, GenerationOptions, Message } from '@/lib/ai/types';
import { PermanentProviderError, TemporaryProviderError, isRetryableError } from '@/lib/ai/errors';
import { buildProviderClient, getProviderByName } from './providers';
import { disableModel } from './catalog';

/**
 * The gateway router.
 *
 * Given a published model id, it works out which backend should serve the
 * request, what to do when that backend fails, and which model to use when
 * the caller did not name one.
 *
 * The failover order is deliberate:
 *
 *   1. The exact model that was asked for, on its own provider.
 *   2. The same model on a different provider. Many backends serve the same
 *      underlying weights, so this is the closest substitute that exists.
 *   3. Another model of the same tier. This changes the answer's character, so
 *      it is only reached when nothing else is left, and the response header
 *      says the substitution happened.
 *
 * The caller is never told a failure happened unless every option failed.
 * Whether a substitution occurred is reported in the response headers so a
 * client can see it without parsing the body.
 */

export interface ResolvedModel {
  slug: string;
  displayName: string;
  tier: string;
  capabilities: string[];
  contextWindow: number;
  maxOutputTokens: number;
  isFree: boolean;
  providerName: string;
  upstreamModel: string;
  providerId: string;
}

export interface RouteCandidate {
  model: ResolvedModel;
  provider: AIProvider;
  /** True when this is not the model the caller asked for. */
  isSubstitute: boolean;
}

/** Maps a catalogue row into the shape the router works with. */
function toResolvedModel(row: {
  slug: string;
  displayName: string;
  tier: string;
  capabilities: string | null;
  contextWindow: number;
  maxOutputTokens: number;
  isFree: boolean;
  upstreamModel: string;
  providerId: string;
  provider: { name: string };
}): ResolvedModel {
  return {
    slug: row.slug,
    displayName: row.displayName,
    tier: row.tier,
    capabilities: (row.capabilities || '').split(',').map((c) => c.trim()).filter(Boolean),
    contextWindow: row.contextWindow,
    maxOutputTokens: row.maxOutputTokens,
    isFree: row.isFree,
    providerName: row.provider.name,
    upstreamModel: row.upstreamModel,
    providerId: row.providerId,
  };
}

/** Looks up a published model id. Returns null when it is unknown or disabled. */
export async function resolveModel(slug: string): Promise<ResolvedModel | null> {
  const row = await prisma.gatewayModel.findUnique({
    where: { slug },
    include: { provider: { select: { name: true } } },
  });
  if (!row || !row.isEnabled) return null;
  return toResolvedModel(row);
}

/**
 * The base score for each tier, before the request is taken into account.
 *
 * A balanced model is the sensible default for a request that says nothing
 * about what it needs. Quality is a close second. Fast models are the
 * cheapest.
 *
 * The tier is about speed and quality. Vision and reasoning are capabilities
 * and are scored from the capability list, because a model that can see is
 * still a general purpose model.
 */
const TIER_BASE_SCORE: Record<string, number> = {
  balanced: 40,
  quality: 35,
  fast: 30,
};

/**
 * Chooses a model when the caller did not name one.
 *
 * The signals are deliberately few. Vision wins if the request carries images.
 * Reasoning wins if the caller asked for a reasoning budget. Otherwise the
 * balanced tier is the default, because it is the tier we seeded to be good
 * enough for most work without being needlessly expensive.
 *
 * The tiebreak matters more than it looks. Every free model lands in the
 * fast tier, because free models are cheap, so the tier alone cannot order
 * them and an earlier version picked one at random. Context window and
 * capability count break the tie, which is what a person would do: a model
 * with a large context and tool support is the better default than a small
 * one with neither, at the same price.
 */
export async function autoSelectModel(input: {
  hasImages?: boolean;
  wantsReasoning?: boolean;
  prefersFree?: boolean;
}): Promise<ResolvedModel | null> {
  const eligible = await prisma.gatewayModel.findMany({
    where: {
      isEnabled: true,
      isAutoSelectable: true,
      // A plan that cannot call paid models must not have one picked for it.
      ...(input.prefersFree ? { isFree: true } : {}),
    },
    include: { provider: { select: { name: true, isEnabled: true } } },
    orderBy: [{ sortOrder: 'asc' }, { inputPricePerMillion: 'asc' }],
  });

  if (eligible.length === 0) return null;

  const scored = eligible
    // A model whose provider is switched off cannot serve anything.
    .filter((row) => row.provider?.isEnabled !== false)
    .map((row) => {
      const caps = (row.capabilities || '').split(',').map((c) => c.trim());
      let score = TIER_BASE_SCORE[row.tier] ?? 25;

      // What the request asks for.
      if (input.hasImages) {
        if (caps.includes('vision')) score += 100;
        else score -= 40;
      }
      if (input.wantsReasoning) {
        // Reasoning is a capability. The tier says how fast and how good a
        // model is, not what it can do.
        if (caps.includes('reasoning')) score += 100;
        else score -= 25;
      }
      if (input.prefersFree && row.isFree) score += 15;

      // More usable context is better at the same price. The scale is
      // logarithmic, because the difference between 4K and 32K matters and
      // the difference between 256K and 512K does not.
      score += Math.min(20, Math.log10(Math.max(1, row.contextWindow)) * 3.5);

      // A model that can call tools and reason is more broadly useful.
      if (caps.includes('tools')) score += 3;
      if (caps.includes('reasoning')) score += 2;

      // Cheaper is the last tiebreaker, never the main signal.
      score += Math.max(0, 10 - row.inputPricePerMillion * 3);

      return { row, score };
    });

  if (scored.length === 0) return null;

  scored.sort((a, b) => b.score - a.score);
  return toResolvedModel(scored[0].row as never);
}

/**
 * Builds the ordered list of backends to try for a model.
 *
 * The first entry is the model exactly as requested. The rest are substitutes.
 */
export async function resolveCandidates(model: ResolvedModel): Promise<RouteCandidate[]> {
  const candidates: RouteCandidate[] = [];

  const pushCandidate = async (row: {
    slug: string;
    displayName: string;
    tier: string;
    capabilities: string | null;
    contextWindow: number;
    maxOutputTokens: number;
    isFree: boolean;
    upstreamModel: string;
    providerId: string;
    provider: { name: string; isEnabled?: boolean };
  }, isSubstitute: boolean) => {
    if (candidates.some((c) => c.model.slug === row.slug)) return;

    const providerRow = await getProviderByName(row.provider.name);
    if (!providerRow || !providerRow.isEnabled) return;

    const client = buildProviderClient(providerRow);
    if (!client) return;

    candidates.push({
      model: { ...toResolvedModel(row as never), providerName: row.provider.name },
      provider: client,
      isSubstitute,
    });
  };

  // 1. The requested model.
  const primary = await prisma.gatewayModel.findUnique({
    where: { slug: model.slug },
    include: { provider: { select: { name: true, isEnabled: true } } },
  });
  if (primary) await pushCandidate(primary as never, false);

  // 2. The same underlying model on a different provider. Many backends serve
  //    the same weights, so this is the closest substitute that exists.
  const primaryRow = await prisma.gatewayModel.findUnique({
    where: { slug: model.slug },
    select: { upstreamSignature: true },
  });

  if (primaryRow?.upstreamSignature) {
    const sameModel = await prisma.gatewayModel.findMany({
      where: {
        upstreamSignature: primaryRow.upstreamSignature,
        isEnabled: true,
        providerId: { not: model.providerId },
      },
      include: { provider: { select: { name: true, isEnabled: true } } },
      orderBy: { inputPricePerMillion: 'asc' },
      take: 3,
    });
    for (const row of sameModel) await pushCandidate(row as never, true);
  }

  // 3. Another model of the same tier, cheapest first.
  const tierFallback = await prisma.gatewayModel.findMany({
    where: { isEnabled: true, tier: model.tier, slug: { not: model.slug } },
    include: { provider: { select: { name: true, isEnabled: true } } },
    orderBy: [{ inputPricePerMillion: 'asc' }, { sortOrder: 'asc' }],
    take: 2,
  });
  for (const row of tierFallback) await pushCandidate(row as never, true);

  return candidates;
}

export interface RouteOutcome {
  response: AIResponse;
  provider: string;
  model: string;
  substitute: boolean;
}

/**
 * Runs a request against the candidate list, failing over on retryable
 * errors. A 400 or a 401 is returned to the caller immediately, because
 * retrying a rejected request cannot succeed and only burns quota.
 */
export async function routeGenerate(
  model: ResolvedModel,
  messages: Message[],
  options?: GenerationOptions
): Promise<RouteOutcome> {
  const candidates = await resolveCandidates(model);
  if (candidates.length === 0) {
    throw new PermanentProviderError(
      `No provider is available to serve model "${model.slug}".`,
      model.providerName,
      503
    );
  }

  let lastError: Error | undefined;

  for (const candidate of candidates) {
    try {
      // The upstream model is passed here, not left to the provider's own
      // default. The catalogue maps a published id to a specific model on a
      // specific provider, and that mapping is the whole point: without it
      // every request would go to whatever model the provider row happens to
      // name, and the published id would be a lie.
      const response = await candidate.provider.generateResponse(messages, {
        ...options,
        model: candidate.model.upstreamModel,
      });
      return {
        response,
        provider: candidate.provider.name,
        model: candidate.model.upstreamModel,
        substitute: candidate.isSubstitute,
      };
    } catch (err: unknown) {
      lastError = err as Error;

      // A 404 from a provider means it will not serve this model, even
      // though it still lists it. The catalogue entry points at that
      // provider, so it is taken out rather than tried again on every
      // request.
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404) {
        void disableModel(candidate.model.slug, candidate.provider.name);
      }

      if (!isRetryableError(err)) throw err;
    }
  }

  throw new TemporaryProviderError(
    `Every provider failed for model "${model.slug}". ${lastError?.message || ''}`.trim(),
    model.providerName,
    503
  );
}

/**
 * Streams a request with failover.
 *
 * If the first provider fails before emitting any text, the next candidate
 * takes over transparently. Once text has been sent, switching providers
 * would duplicate content, so the stream ends with an error instead.
 */
export async function* routeStream(
  model: ResolvedModel,
  messages: Message[],
  options?: GenerationOptions
): AsyncIterable<AIStreamChunk> {
  const candidates = await resolveCandidates(model);
  if (candidates.length === 0) {
    yield { type: 'error', error: `No provider is available to serve model "${model.slug}".` };
    return;
  }

  let lastError: Error | undefined;

  for (const candidate of candidates) {
    let emitted = false;

    try {
      // The upstream model is set here for the same reason it is set in
      // routeGenerate.
      const stream = candidate.provider.streamResponse(messages, {
        ...options,
        model: candidate.model.upstreamModel,
      });
      for await (const chunk of stream) {
        if (chunk.type === 'text' && chunk.content) emitted = true;
        yield {
          ...chunk,
          model: candidate.model.upstreamModel,
          provider: candidate.provider.name,
          substituted: candidate.isSubstitute,
        };
      }
      return;
    } catch (err: unknown) {
      lastError = err as Error;

      // See the note in routeGenerate. A provider that has stopped serving
      // the model is taken out of the catalogue.
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404) {
        void disableModel(candidate.model.slug, candidate.provider.name);
      }

      // The error text is for the operator's logs, not for the caller. A
      // provider error body can carry the request, the upstream model id, and
      // sometimes credential fragments.
      console.warn(
        `[Gateway] ${candidate.model.slug} failed via ${candidate.provider.name}:`,
        (err as Error).message
      );

      if (emitted) {
        yield {
          type: 'error',
          error: 'The connection dropped mid-stream. Retry the request to continue.',
        };
        return;
      }

      if (!isRetryableError(err)) {
        yield {
          type: 'error',
          error: 'The model provider rejected the request.',
        };
        return;
      }
    }
  }

  yield {
    type: 'error',
    error: `No backend was able to serve "${model.slug}".`,
  };
}
