import { prisma } from '@/lib/db/prisma';
import { AIProvider, AIResponse, AIStreamChunk, GenerationOptions, Message } from '@/lib/ai/types';
import { PermanentProviderError, TemporaryProviderError, isRetryableError } from '@/lib/ai/errors';
import { buildProviderClient, getProviderByName, decryptProviderKey, isKeylessProvider } from './providers';
import { markOfferingUnavailable } from './catalog';
import { lookupKnownModel } from './model-intelligence';
import { MediaKind, MediaResult, mediaCalls, readMediaResult, readVideoStatusResult, videoStatusCalls } from './media';

interface CircuitState {
  failures: number;
  lastFailureAt: number;
  cooldownUntil: number;
}

const CIRCUIT_WINDOW_MS = 60_000;
const CIRCUIT_COOLDOWN_MS = 45_000;
const CIRCUIT_THRESHOLD = 3;
const CIRCUIT_MAX_ENTRIES = 500;
const circuitBreaker = new Map<string, CircuitState>();

function circuitKey(modelId: string, providerName: string): string {
  return `${modelId}:${providerName}`;
}

function pruneCircuitBreaker(now: number): void {
  for (const [key, state] of circuitBreaker.entries()) {
    const expiredCooldown = state.cooldownUntil > 0 && now >= state.cooldownUntil;
    const staleWindow = state.cooldownUntil === 0 && now - state.lastFailureAt >= CIRCUIT_WINDOW_MS;
    if (expiredCooldown || staleWindow) {
      circuitBreaker.delete(key);
    }
  }
  while (circuitBreaker.size > CIRCUIT_MAX_ENTRIES) {
    const oldest = circuitBreaker.keys().next().value;
    if (!oldest) break;
    circuitBreaker.delete(oldest);
  }
}

function isCoolingDown(modelId: string, providerName: string): boolean {
  const now = Date.now();
  const state = circuitBreaker.get(circuitKey(modelId, providerName));
  if (state && now < state.cooldownUntil) return true;
  const wildcard = circuitBreaker.get(circuitKey('*', providerName));
  if (wildcard && now < wildcard.cooldownUntil) return true;
  return false;
}

export function markProviderCircuitCooldown(providerName: string, cooldownMs = CIRCUIT_COOLDOWN_MS): void {
  const now = Date.now();
  circuitBreaker.set(circuitKey('*', providerName), {
    failures: CIRCUIT_THRESHOLD,
    lastFailureAt: now,
    cooldownUntil: now + cooldownMs,
  });
  if (circuitBreaker.size > CIRCUIT_MAX_ENTRIES) pruneCircuitBreaker(now);
}

export function clearProviderCircuitCooldown(providerName: string): void {
  circuitBreaker.delete(circuitKey('*', providerName));
}

function recordCircuitSuccess(modelId: string, providerName: string): void {
  circuitBreaker.delete(circuitKey(modelId, providerName));
}

function recordCircuitFailure(modelId: string, providerName: string, status?: number): void {
  if (
    status !== undefined &&
    status !== 401 &&
    status !== 402 &&
    status !== 408 &&
    status !== 429 &&
    status < 500
  ) {
    return;
  }
  const now = Date.now();
  if (circuitBreaker.size >= CIRCUIT_MAX_ENTRIES) pruneCircuitBreaker(now);
  const key = circuitKey(modelId, providerName);
  const prev = circuitBreaker.get(key);
  const failures = prev && now - prev.lastFailureAt < CIRCUIT_WINDOW_MS ? prev.failures + 1 : 1;
  circuitBreaker.set(key, {
    failures,
    lastFailureAt: now,
    cooldownUntil: failures >= CIRCUIT_THRESHOLD ? now + CIRCUIT_COOLDOWN_MS : 0,
  });
}

export function resetRouterCircuitBreaker(): void {
  circuitBreaker.clear();
}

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
  /** The catalogue row, so the fallback list can be looked up. */
  modelId: string;
}

export interface RouteCandidate {
  model: ResolvedModel;
  provider: AIProvider;
  /** True when this is not the model the caller asked for. */
  isSubstitute: boolean;
}

/** Maps a catalogue row into the shape the router works with. */
function toResolvedModel(row: {
  id: string;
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
  const intel = lookupKnownModel(row.upstreamModel || row.slug);
  const explicitlyFreeVariant = /:free$/i.test((row.upstreamModel || '').trim());
  const isFree = intel?.isPaidCommercial && !explicitlyFreeVariant ? false : row.isFree;

  return {
    slug: row.slug,
    displayName: row.displayName,
    tier: row.tier,
    capabilities: (row.capabilities || '').split(',').map((c) => c.trim()).filter(Boolean),
    contextWindow: row.contextWindow > 0 ? row.contextWindow : (intel?.contextWindow ?? 32768),
    maxOutputTokens: row.maxOutputTokens > 0 ? row.maxOutputTokens : (intel?.maxOutputTokens ?? 4096),
    isFree,
    providerName: row.provider.name,
    upstreamModel: row.upstreamModel,
    providerId: row.providerId,
    modelId: row.id,
  };
}

/**
 * Looks up a published model id, whether or not it is currently enabled.
 *
 * A model that is out of rotation is still a model the gateway published, and
 * telling a caller it never existed sends them looking for a typo instead of
 * telling them to try again.
 */
export async function findModel(slug: string): Promise<ResolvedModel | null> {
  const row = await prisma.gatewayModel.findUnique({
    where: { slug },
    include: { provider: { select: { name: true } } },
  });
  if (!row) return null;
  return toResolvedModel(row);
}

/** Looks up a published model id. Returns null when it is unknown or disabled. */
export async function resolveModel(slug: string): Promise<ResolvedModel | null> {
  const row = await prisma.gatewayModel.findUnique({
    where: { slug },
    include: { provider: { select: { name: true, isEnabled: true } } },
  });
  if (!row || !row.isEnabled || row.provider?.isEnabled === false) return null;
  return toResolvedModel(row);
}

/**
 * Recognizes the gateway's automatic model-selection sentinel slugs
 * ("auto", "aether-auto", or blank) case-insensitively.
 */
export function isAutoModelSlug(slug?: string | null): boolean {
  const clean = (slug || '').trim().toLowerCase();
  return clean === '' || clean === 'auto' || clean === 'aether-auto';
}

function isFreeAllowedRow(row: { isFree: boolean; upstreamModel?: string | null; slug: string }): boolean {
  if (!row.isFree) return false;
  const intel = lookupKnownModel(row.upstreamModel || row.slug);
  const explicitlyFree = /:free$/i.test((row.upstreamModel || '').trim());
  return !(intel?.isPaidCommercial && !explicitlyFree);
}

/** Looks up a model suitable for media (image, speech, etc.), with smart auto & free-plan fallback */
export async function resolveMediaModel(
  slug: string,
  kind: MediaKind,
  options?: { prefersFree?: boolean }
): Promise<ResolvedModel | null> {
  const cleanSlug = (slug || '').trim();
  const isAuto = isAutoModelSlug(cleanSlug);

  if (!isAuto) {
    const direct = await resolveModel(cleanSlug);
    if (
      direct &&
      direct.capabilities.includes(kind) &&
      (!options?.prefersFree || direct.isFree)
    ) {
      return direct;
    }
  }

  const candidates = await prisma.gatewayModel.findMany({
    where: {
      isEnabled: true,
      provider: { isEnabled: true },
      ...(options?.prefersFree ? { isFree: true } : {}),
      OR: [
        { capabilities: { contains: kind } },
        { kind: kind },
      ],
      ...(!isAuto
        ? {
            AND: [
              {
                OR: [
                  { slug: { contains: cleanSlug, mode: 'insensitive' } },
                  { displayName: { contains: cleanSlug, mode: 'insensitive' } },
                ],
              },
            ],
          }
        : {}),
    },
    include: { provider: { select: { name: true, isEnabled: true } } },
    orderBy: [{ isFree: 'desc' }, { sortOrder: 'asc' }],
    take: 12,
  });

  const viable = candidates
    .filter((row) => row.provider?.isEnabled !== false)
    .filter((row) => (!options?.prefersFree ? true : isFreeAllowedRow(row)))
    .sort((a, b) => {
      const aCooling = isCoolingDown(a.id, a.provider.name);
      const bCooling = isCoolingDown(b.id, b.provider.name);
      if (aCooling !== bCooling) return Number(aCooling) - Number(bCooling);
      return Number(b.isFree) - Number(a.isFree) || a.sortOrder - b.sortOrder;
    });

  if (viable.length > 0) return toResolvedModel(viable[0]);
  if (!isAuto) return resolveModel(cleanSlug);
  return null;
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
 * Reasoning wins if the caller asked for a reasoning budget. Tools wins if
 * tool definitions are attached. Otherwise the balanced tier is the default,
 * because it is the tier we seeded to be good enough for most work without
 * being needlessly expensive.
 *
 * Cooling-down models (whose circuit breaker recently tripped) are heavily
 * penalized so healthy models win automatically, and tiebreaks use context
 * window, capabilities, and price.
 */
export async function autoSelectModel(input: {
  hasImages?: boolean;
  wantsReasoning?: boolean;
  needsTools?: boolean;
  prefersFree?: boolean;
}): Promise<ResolvedModel | null> {
  const eligible = await prisma.gatewayModel.findMany({
    where: {
      isEnabled: true,
      isAutoSelectable: true,
      // Only a chat model can answer a chat request. The catalogue also
      // carries speech, image and video models, and the picker must never
      // choose one of those for a conversation.
      kind: 'chat',
      // A plan that cannot call paid models must not have one picked for it.
      ...(input.prefersFree ? { isFree: true } : {}),
    },
    include: {
      provider: { select: { name: true, isEnabled: true } },
      offerings: { select: { providerId: true, isLive: true } },
    },
    orderBy: [{ sortOrder: 'asc' }, { inputPricePerMillion: 'asc' }],
  });

  if (eligible.length === 0) return null;

  const planFiltered = eligible
    // A model whose provider is switched off cannot serve anything.
    .filter((row) => row.provider?.isEnabled !== false)
    // Never auto-select a model that cannot answer chat completions.
    .filter((row) => {
      const caps = (row.capabilities || '').split(',').map((c) => c.trim()).filter(Boolean);
      return caps.length === 0 || caps.includes('chat');
    })
    // Never auto-select a commercial paid model when prefersFree is true, even if an older DB row marked isFree=true.
    .filter((row) => (!input.prefersFree ? true : isFreeAllowedRow(row)));

  if (planFiltered.length === 0) return null;

  // Prefer models that have at least one live provider offering (or legacy rows
  // with no offering table entries yet). Fall back to the full enabled pool only
  // if every single offering was temporarily marked stale, rather than 503ing.
  const withLiveOfferings = planFiltered.filter(
    (row) => !row.offerings || row.offerings.length === 0 || row.offerings.some((o) => o.isLive)
  );
  const candidatePool = withLiveOfferings.length > 0 ? withLiveOfferings : planFiltered;

  const scored = candidatePool.map((row) => {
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
    if (input.needsTools) {
      if (caps.includes('tools')) score += 100;
      else score -= 30;
    }
    if (input.prefersFree && row.isFree) score += 15;

    // Deprioritize models currently inside a failure circuit-breaker cooldown so
    // `model: "auto"` routes straight around unhealthy models or providers.
    if (row.id && row.provider?.name && isCoolingDown(row.id, row.provider.name)) {
      score -= 200;
    }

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
 * The first entry is the model exactly as requested. The rest are substitutes
 * when `allowSubstitute` is enabled (e.g. `model: "auto"`).
 */
export async function resolveCandidates(
  model: ResolvedModel,
  options?: {
    allowSubstitute?: boolean;
    prefersFree?: boolean;
    hasImages?: boolean;
    wantsReasoning?: boolean;
    needsTools?: boolean;
  }
): Promise<RouteCandidate[]> {
  const allowSubstitute = options?.allowSubstitute ?? true;
  const candidates: RouteCandidate[] = [];
  const seenPrimaryProviders = new Set<string>();
  const seenProviderModels = new Set<string>();

  const pushCandidate = async (
    row: {
      id: string;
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
    },
    isSubstitute: boolean
  ) => {
    const key = `${row.providerId}:${row.upstreamModel}`;
    // Never try the exact same provider + upstream model twice.
    if (seenProviderModels.has(key)) return;
    // For the requested model itself, try each backend once.
    if (!isSubstitute && seenPrimaryProviders.has(row.providerId)) return;

    const providerRow = await getProviderByName(row.provider.name);
    if (!providerRow || !providerRow.isEnabled) return;

    const client = buildProviderClient(providerRow);
    if (!client) return;

    seenProviderModels.add(key);
    if (!isSubstitute) seenPrimaryProviders.add(row.providerId);
    candidates.push({
      model: { ...toResolvedModel(row as never), providerName: row.provider.name },
      provider: client,
      isSubstitute,
    });
  };

  // 1. The requested model, and the other backends that serve the same one.
  //
  //    A published model keeps one catalogue row, so the other backends are
  //    recorded in the offering table. This is what lets a request for one
  //    model be answered by the same model somewhere else when the first
  //    backend will not serve it, rather than by a different model.
  const [primary, offerings] = await Promise.all([
    prisma.gatewayModel.findUnique({
      where: { slug: model.slug },
      include: { provider: { select: { name: true, isEnabled: true } } },
    }),
    prisma.gatewayOffering.findMany({
      where: { modelId: model.modelId },
      include: { provider: { select: { name: true, isEnabled: true } } },
    }),
  ]);

  if (offerings.length > 0) {
    // A backend that has refused this model is deprioritized after live
    // offerings, unless allowSubstitute is false (explicit model choice) and
    // no other live offering exists, in which case we still attempt the
    // primary provider rather than failing locally without sending the request.
    const live = offerings.filter((o) => o.isLive);
    const pool = live.length > 0 || allowSubstitute ? live : offerings;
    const ordered = [...pool].sort((a, b) => {
      const aCooling = isCoolingDown(model.modelId, a.provider.name);
      const bCooling = isCoolingDown(model.modelId, b.provider.name);
      if (aCooling !== bCooling) return Number(aCooling) - Number(bCooling);
      return Number(b.isPrimary) - Number(a.isPrimary);
    });

    for (const offering of ordered) {
      if (!primary) break;
      await pushCandidate(
        {
          ...primary,
          upstreamModel: offering.upstreamModel,
          providerId: offering.providerId,
          provider: offering.provider,
        } as never,
        false
      );
    }

    if (candidates.length === 0 && !allowSubstitute && primary) {
      await pushCandidate(primary as never, false);
    }
  } else if (primary) {
    // The offering table has not been built yet, so the catalogue row is the
    // only thing to go on.
    await pushCandidate(primary as never, false);
  }

  // 2. Another model of the same tier (only when substitution is allowed, e.g. `auto`),
  //    expanding to other auto-selectable tiers when the same tier is sparse.
  //
  //    When a caller explicitly chooses a specific model, allowSubstitute is false so
  //    an error with the chosen model returns an immediate error instead of silently
  //    switching to a different model.
  if (!allowSubstitute) {
    return candidates;
  }

  const sameTierRows = await prisma.gatewayModel.findMany({
    where: {
      isEnabled: true,
      isAutoSelectable: true,
      provider: { isEnabled: true },
      kind: 'chat',
      tier: model.tier,
      slug: { not: model.slug },
      ...(options?.prefersFree ? { isFree: true } : {}),
    },
    include: { provider: { select: { name: true, isEnabled: true } } },
    orderBy: [{ inputPricePerMillion: 'asc' }, { sortOrder: 'asc' }],
    take: 10,
  });

  let fallbackPool = [...sameTierRows];

  // If the same tier has too few viable substitutes (common when only a few
  // free models exist or an entire tier is degraded), also pull cross-tier
  // auto-selectable chat models so `model: "auto"` stays resilient.
  if (fallbackPool.filter((r) => r.slug !== model.slug).length < 4) {
    const crossTierRows = await prisma.gatewayModel.findMany({
      where: {
        isEnabled: true,
        isAutoSelectable: true,
        provider: { isEnabled: true },
        kind: 'chat',
        slug: { not: model.slug },
        ...(options?.prefersFree ? { isFree: true } : {}),
      },
      include: { provider: { select: { name: true, isEnabled: true } } },
      orderBy: [{ inputPricePerMillion: 'asc' }, { sortOrder: 'asc' }],
      take: 10,
    });
    const seenSlugs = new Set(fallbackPool.map((r) => r.slug));
    for (const extra of crossTierRows) {
      if (!seenSlugs.has(extra.slug)) {
        seenSlugs.add(extra.slug);
        fallbackPool.push(extra);
      }
    }
  }

  const scoredSubstitutes = fallbackPool
    .filter((row) => row.slug !== model.slug)
    .filter((row) => row.provider?.isEnabled !== false)
    .filter((row) => {
      const caps = (row.capabilities || '').split(',').map((c) => c.trim());
      return caps.includes('chat');
    })
    .filter((row) => (!options?.prefersFree ? true : isFreeAllowedRow(row)))
    .map((row) => {
      const caps = (row.capabilities || '').split(',').map((c) => c.trim());
      let priority = 0;
      if (row.id && row.provider?.name && isCoolingDown(row.id, row.provider.name)) priority -= 200;
      // Prefer trying another provider first before falling back to another model on the same provider.
      if (!seenPrimaryProviders.has(row.providerId)) priority += 40;
      if (row.tier === model.tier) priority += 20;
      if (options?.hasImages && caps.includes('vision')) priority += 60;
      if (options?.wantsReasoning && caps.includes('reasoning')) priority += 60;
      if (options?.needsTools && caps.includes('tools')) priority += 60;
      return { row, priority };
    })
    .sort((a, b) => b.priority - a.priority);

  let substitutesAdded = 0;
  for (const { row } of scoredSubstitutes) {
    if (substitutesAdded >= 4) break;
    const beforeCount = candidates.length;
    await pushCandidate(row as never, true);
    if (candidates.length > beforeCount) {
      substitutesAdded += 1;
    }
  }

  return candidates;
}

export interface RouteOutcome {
  response: AIResponse;
  provider: string;
  model: string;
  /** Canonical published Aether slug of the model that answered. */
  modelSlug: string;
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
  const candidates = await resolveCandidates(model, {
    allowSubstitute: options?.allowSubstitute,
    prefersFree: options?.prefersFree,
    hasImages: Boolean(options?.images?.length),
    wantsReasoning: Boolean(options?.wantsReasoning || options?.reasoningEffort),
    needsTools: Boolean(options?.needsTools || options?.tools?.length),
  });
  if (candidates.length === 0) {
    throw new PermanentProviderError(
      `No provider is available to serve model "${model.slug}".`,
      model.providerName,
      503
    );
  }

  let lastError: Error | undefined;

  for (const candidate of candidates) {
    if (options?.signal?.aborted) {
      const abortErr = new Error('The request was aborted by the client.');
      abortErr.name = 'AbortError';
      throw abortErr;
    }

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
      recordCircuitSuccess(candidate.model.modelId, candidate.provider.name);
      return {
        response,
        provider: candidate.provider.name,
        model: candidate.model.upstreamModel,
        modelSlug: candidate.model.slug,
        substitute: candidate.isSubstitute,
      };
    } catch (err: unknown) {
      if (options?.signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
        throw err;
      }

      lastError = err as Error;

      const status = (err as { statusCode?: number }).statusCode;
      recordCircuitFailure(candidate.model.modelId, candidate.provider.name, status);

      // A 404 or a 403 from a provider means it will not serve this model,
      // even though it still lists it. A provider on a free tier lists every
      // model and refuses the paid ones. The offering is marked as unable to
      // serve, so the next request goes straight to a backend that can,
      // rather than paying for a rejected call first.
      if (status === 404 || status === 403) {
        void markOfferingUnavailable(candidate.model.modelId, candidate.model.providerId);
      }

      // A request the provider rejects outright is the caller's problem, and
      // only the model they asked for can say so. A substitute that cannot
      // serve the request is not the caller's problem, and the next candidate
      // may well serve it.
      if (!isRetryableError(err)) {
        if (!candidate.isSubstitute) throw err;
        continue;
      }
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
  const candidates = await resolveCandidates(model, {
    allowSubstitute: options?.allowSubstitute,
    prefersFree: options?.prefersFree,
    hasImages: Boolean(options?.images?.length),
    wantsReasoning: Boolean(options?.wantsReasoning || options?.reasoningEffort),
    needsTools: Boolean(options?.needsTools || options?.tools?.length),
  });
  if (candidates.length === 0) {
    yield { type: 'error', error: `No provider is available to serve model "${model.slug}".` };
    return;
  }

  let lastError: Error | undefined;

  for (const candidate of candidates) {
    if (options?.signal?.aborted) {
      return;
    }

    let emitted = false;

    try {
      // The upstream model is set here for the same reason it is set in
      // routeGenerate.
      const stream = candidate.provider.streamResponse(messages, {
        ...options,
        model: candidate.model.upstreamModel,
      });
      for await (const chunk of stream) {
        if (chunk.type === 'text' && (chunk.content || chunk.reasoning)) emitted = true;
        if (chunk.type === 'tool_call') emitted = true;
        yield {
          ...chunk,
          model: candidate.model.upstreamModel,
          modelSlug: candidate.model.slug,
          provider: candidate.provider.name,
          substituted: candidate.isSubstitute,
        };
      }
      recordCircuitSuccess(candidate.model.modelId, candidate.provider.name);
      return;
    } catch (err: unknown) {
      if (options?.signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
        return;
      }

      lastError = err as Error;

      // See the note in routeGenerate. A provider that has stopped serving
      // the model, or that refuses it, is taken out of the running.
      const status = (err as { statusCode?: number }).statusCode;
      recordCircuitFailure(candidate.model.modelId, candidate.provider.name, status);
      if (status === 404 || status === 403) {
        void markOfferingUnavailable(candidate.model.modelId, candidate.model.providerId);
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
          upstreamError: (err as Error).message,
          statusCode: status,
        };
        return;
      }

      if (!isRetryableError(err)) {
        // A substitute that cannot serve the request is not the caller's
        // problem, and the next candidate may well serve it.
        if (candidate.isSubstitute) continue;
        yield {
          type: 'error',
          error: `Model "${model.slug}" returned an error${status ? ` (HTTP ${status})` : ''}: the model endpoint rejected the request.`,
          upstreamError: (err as Error).message,
          statusCode: status,
        };
        return;
      }
    }
  }

  const lastStatus = (lastError as { statusCode?: number } | undefined)?.statusCode;
  yield {
    type: 'error',
    error: `Model "${model.slug}" returned an error${lastStatus ? ` (HTTP ${lastStatus})` : ''} and could not complete the request.`,
    upstreamError: lastError?.message,
    statusCode: lastStatus ?? 503,
  };
}

/**
 * Carries a media request to a backend that can serve it.
 *
 * The order is the same as for a chat request: the model on its own backend
 * first, then the same model on a different backend, then a model of the same
 * kind that costs less.
 *
 * Within a backend there are two conventions for the route, and the one the
 * backend does not serve answers 404, so the other is tried.
 */
export async function routeMedia(
  model: ResolvedModel,
  kind: MediaKind,
  input: {
    text?: string;
    voice?: string;
    format?: string;
    speed?: number;
    prompt?: string;
    size?: string;
    count?: number;
    audio?: { data: string; mediaType: string };
  }
): Promise<MediaResult & { provider: string }> {
  const attempts = await mediaProvidersFor(model, kind);

  if (attempts.length === 0) {
    throw new PermanentProviderError(
      `No backend serves "${model.slug}".`,
      model.providerName,
      503
    );
  }

  let lastError: Error | null = null;

  for (const attempt of attempts) {
    let providerRejectedModel = false;
    for (const call of mediaCalls(attempt.row, kind, input, attempt.upstreamModel)) {
      try {
        const isGet = !call.body && !call.form;
        const response = await fetch(call.url, {
          method: isGet ? 'GET' : 'POST',
          headers: call.headers,
          body: call.form ? call.form : (call.body ? JSON.stringify(call.body) : undefined),
          signal: AbortSignal.timeout(60_000),
        });

        // The backend does not serve this route. The other convention may
        // work, so the other candidate is tried.
        if (response.status === 404 && !kindToleratesNotFound(kind)) {
          lastError = new Error(`${call.url} is not a route this backend serves.`);
          continue;
        }

        if (!response.ok) {
          const body = await response.text().catch(() => '');
          lastError = new TemporaryProviderError(
            `The backend answered ${response.status}: ${body.slice(0, 300)}`,
            attempt.row.name,
            response.status
          );
          recordCircuitFailure(model.modelId, attempt.row.name, response.status);
          if (response.status === 403) {
            providerRejectedModel = true;
            break;
          }
          continue;
        }

        const result = await readMediaResult(kind, response);
        if (kind === 'image' && (!result.images || result.images.length === 0)) {
          lastError = new Error('No images returned by backend');
          continue;
        }
        if (kind === 'speech' && (!result.audio || result.audio.length === 0)) {
          lastError = new Error('No audio returned by backend');
          continue;
        }
        if (kind === 'transcription' && typeof result.text !== 'string') {
          lastError = new Error('No transcript returned by backend');
          continue;
        }
        if (kind === 'video' && !result.video && !result.id) {
          lastError = new Error('No video or job id returned by backend');
          continue;
        }
        recordCircuitSuccess(model.modelId, attempt.row.name);
        return { ...result, provider: attempt.row.name };
      } catch (err: unknown) {
        lastError = err as Error;
        const status = (err as { statusCode?: number }).statusCode;
        recordCircuitFailure(model.modelId, attempt.row.name, status);
        if (status === 404 || status === 403) {
          providerRejectedModel = true;
        }
      }
    }

    if (providerRejectedModel) {
      void markOfferingUnavailable(model.modelId, attempt.row.id);
    }
  }

  throw new TemporaryProviderError(
    `Every backend failed for "${model.slug}". ${lastError?.message || ''}`.trim(),
    model.providerName,
    503
  );
}

/**
 * Whether a 404 from the provider means the model is gone.
 *
 * For a route the backend does not serve, a 404 says nothing about the model,
 * so the other convention is tried.
 */
function kindToleratesNotFound(kind: MediaKind): boolean {
  return kind === 'speech' || kind === 'transcription';
}

/**
 * The backends to try for a media request, in order.
 *
 * The model on its own backend first, then the same model on another backend
 * that offers it, skipping unauthenticated or disabled backends and putting
 * cooling-down backends last.
 */
async function mediaProvidersFor(
  model: ResolvedModel,
  kind: MediaKind
): Promise<{ row: ProviderRecordRow; upstreamModel: string }[]> {
  void kind;
  const attempts: { row: ProviderRecordRow; upstreamModel: string }[] = [];

  const canAuthenticate = (row: ProviderRecordRow): boolean => {
    if (row.apiKey && row.apiKey.trim()) return true;
    if (typeof isKeylessProvider === 'function') {
      return isKeylessProvider(row.name) || isKeylessProvider(row.apiUrl);
    }
    return false;
  };

  const primary = await prisma.provider.findUnique({
    where: { id: model.providerId },
    select: { id: true, name: true, displayName: true, type: true, apiUrl: true, model: true, apiKey: true, priority: true, isEnabled: true, isSystem: true },
  });
  if (primary && primary.isEnabled) {
    const decrypted: ProviderRecordRow = { ...primary, apiKey: decryptProviderKey(primary.apiKey) };
    if (canAuthenticate(decrypted)) {
      attempts.push({ row: decrypted, upstreamModel: model.upstreamModel });
    }
  }

  const offerings = await prisma.gatewayOffering.findMany({
    where: { modelId: model.modelId, isLive: true },
    orderBy: { isPrimary: 'desc' },
  });

  for (const offering of offerings) {
    if (attempts.some((attempt) => attempt.row.id === offering.providerId)) continue;

    const provider = await prisma.provider.findUnique({
      where: { id: offering.providerId },
      select: { id: true, name: true, displayName: true, type: true, apiUrl: true, model: true, apiKey: true, priority: true, isEnabled: true, isSystem: true },
    });
    if (!provider || !provider.isEnabled) continue;

    const decrypted: ProviderRecordRow = { ...provider, apiKey: decryptProviderKey(provider.apiKey) };
    if (!canAuthenticate(decrypted)) continue;

    attempts.push({
      row: decrypted,
      upstreamModel: offering.upstreamModel,
    });
  }

  // Prefer healthy providers before ones currently in cooldown.
  attempts.sort((a, b) => {
    const aCooling = isCoolingDown(model.modelId, a.row.name);
    const bCooling = isCoolingDown(model.modelId, b.row.name);
    return Number(aCooling) - Number(bCooling);
  });

  return attempts;
}

/** The provider fields a media request needs. */
interface ProviderRecordRow {
  id: string;
  name: string;
  displayName: string;
  type: string;
  apiUrl: string | null;
  model: string;
  apiKey: string | null;
  priority: number;
  isEnabled: boolean;
  isSystem: boolean;
}

/**
 * Asks the backends that could have started a video job how it is getting on.
 *
 * A video job is started on one backend, and that is the only backend that
 * knows its progress, so every backend that serves the model is asked until
 * one recognises the id. The answer is the backend's own: a status while the
 * job runs, the file itself once it is done.
 */
export async function pollVideoStatus(
  model: ResolvedModel,
  jobId: string
): Promise<MediaResult & { provider: string }> {
  const attempts = await mediaProvidersFor(model, 'video');

  if (attempts.length === 0) {
    throw new PermanentProviderError(
      `No backend serves "${model.slug}".`,
      model.providerName,
      503
    );
  }

  let lastError: Error | null = null;

  for (const attempt of attempts) {
    for (const call of videoStatusCalls(attempt.row, jobId)) {
      try {
        const response = await fetch(call.url, {
          method: call.body ? 'POST' : 'GET',
          headers: call.headers,
          body: call.body ? JSON.stringify(call.body) : undefined,
          signal: AbortSignal.timeout(15_000),
        });

        if (response.status === 404) {
          // This backend does not know the job. Another one might.
          lastError = new Error('This backend does not know that job.');
          continue;
        }

        if (!response.ok) {
          lastError = new Error(`The backend answered ${response.status}.`);
          continue;
        }

        const text = await response.text();
        let json: Record<string, unknown> = {};
        try {
          const parsed: unknown = JSON.parse(text);
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            lastError = new Error('The backend did not answer with a JSON object.');
            continue;
          }
          json = parsed as Record<string, unknown>;
        } catch {
          lastError = new Error('The backend did not answer with JSON.');
          continue;
        }

        const result = readVideoStatusResult(json);
        if (result.id || result.status || result.video) {
          return { ...result, provider: attempt.row.name };
        }

        lastError = new Error('The backend did not report a status.');
      } catch (err: unknown) {
        lastError = err as Error;
      }
    }
  }

  throw new TemporaryProviderError(
    lastError?.message || 'No backend could report on that video job.',
    model.providerName,
    502
  );
}
