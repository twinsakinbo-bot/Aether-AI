import { NextRequest, NextResponse } from 'next/server';
import { resolveSession } from '@/lib/auth/session';
import { autoSelectModel, resolveModel, routeStream } from '@/lib/gateway/router';
import {
  checkQuota,
  estimateRequestTokens,
  planCanUsePaidModels,
  rateLimitsFor,
  recordRequest,
  userHasWalletBalance,
} from '@/lib/gateway/usage';
import { resolvePlanId } from '@/lib/billing/plans';
import { checkRateLimit } from '@/lib/security/rate-limiter';
import { sanitizeFilePath } from '@/lib/workspace/files';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_MESSAGES = 20;
const MAX_FILES = 24;
const MAX_WORKSPACE_CHARS = 100_000;
const MAX_CONSOLE_LOGS = 12;

interface WorkspaceFileInput {
  path?: unknown;
  language?: unknown;
  content?: unknown;
}

interface WorkspaceConsoleInput {
  level?: unknown;
  text?: unknown;
}

interface WorkspaceRequestBody {
  model?: string;
  messages?: Array<{ role?: string; content?: string }>;
  files?: WorkspaceFileInput[];
  activeFile?: string;
  consoleLogs?: WorkspaceConsoleInput[];
  temperature?: number;
  maxTokens?: number;
}

const CODING_SYSTEM_PROMPT = `You are Aether Code, an expert software engineer pair-programming inside the user's live multi-file coding workspace.

Rules for file edits and code output:
1. Keep explanations concise, actionable, and grounded in the files shown in the workspace snapshot.
2. Whenever you create or modify a workspace file, output the COMPLETE updated file inside a fenced code block with the relative file path in the fence header using this exact format:
\`\`\`language file="path/to/file.ext"
// complete file content
\`\`\`
3. Never omit lines with placeholders like "// ... rest of file" when editing a file, because users apply your code blocks directly to their workspace.
4. For HTML/CSS/JS browser projects, keep code self-contained and compatible with a sandboxed browser preview (avoid external CDN scripts unless requested).
5. If a runtime error is provided from the preview console, diagnose the root cause clearly and return the fixed file(s).`;

function buildWorkspaceContextBlock(
  rawFiles: WorkspaceFileInput[] | undefined,
  activeFile: string | undefined,
  rawLogs: WorkspaceConsoleInput[] | undefined
): string {
  const validFiles: Array<{ path: string; language: string; content: string }> = [];
  const seen = new Set<string>();

  if (Array.isArray(rawFiles)) {
    for (const item of rawFiles.slice(0, MAX_FILES)) {
      if (!item || typeof item !== 'object') continue;
      const safePath = sanitizeFilePath(typeof item.path === 'string' ? item.path : '');
      if (!safePath || seen.has(safePath)) continue;
      seen.add(safePath);
      const content = typeof item.content === 'string' ? item.content : '';
      const language = typeof item.language === 'string' ? item.language.trim().slice(0, 32) : '';
      validFiles.push({ path: safePath, language, content });
    }
  }

  // Prioritize active file first so it is never truncated out on larger workspaces.
  const safeActive = activeFile ? sanitizeFilePath(activeFile) : null;
  if (safeActive) {
    validFiles.sort((a, b) => (a.path === safeActive ? -1 : b.path === safeActive ? 1 : 0));
  }

  const sections: string[] = [];
  if (validFiles.length > 0) {
    sections.push(
      `Workspace files (${validFiles.length} total${safeActive ? `, active file: ${safeActive}` : ''}):`
    );
    let usedChars = 0;
    for (const file of validFiles) {
      const remaining = MAX_WORKSPACE_CHARS - usedChars;
      if (remaining <= 120) {
        sections.push(`[Truncated remaining file: ${file.path}]`);
        continue;
      }
      const clipped =
        file.content.length > remaining
          ? `${file.content.slice(0, remaining)}\n/* ... truncated due to workspace context cap ... */`
          : file.content;
      usedChars += clipped.length;
      sections.push(`\`\`\`${file.language || 'text'} file="${file.path}"\n${clipped}\n\`\`\``);
    }
  }

  if (Array.isArray(rawLogs) && rawLogs.length > 0) {
    const cleanLogs = rawLogs
      .slice(-MAX_CONSOLE_LOGS)
      .map((entry) => {
        const lvl = typeof entry?.level === 'string' ? entry.level.slice(0, 12) : 'log';
        const txt = typeof entry?.text === 'string' ? entry.text.slice(0, 400) : '';
        return txt ? `[${lvl}] ${txt}` : '';
      })
      .filter(Boolean);

    if (cleanLogs.length > 0) {
      sections.push(`Recent preview console output:\n${cleanLogs.join('\n')}`);
    }
  }

  return sections.join('\n\n');
}

/**
 * Authenticated streaming endpoint for the Aether Coding Workspace (`/code`).
 *
 * Uses the exact same model router, failover, plan gating, quota checks, and
 * usage metering as `/api/playground`, without creating PlaygroundConversation
 * rows so coding sessions stay decoupled from chat history.
 */
export async function POST(req: NextRequest) {
  const session = await resolveSession(req);
  if (session.isGuest || !session.userId) {
    return NextResponse.json(
      { error: 'Sign in to use AI models in the coding workspace.' },
      { status: 401 }
    );
  }

  let body: WorkspaceRequestBody;
  try {
    body = (await req.json()) as WorkspaceRequestBody;
  } catch {
    return NextResponse.json({ error: 'The request body is not valid JSON.' }, { status: 400 });
  }

  const incomingMessages = Array.isArray(body.messages)
    ? body.messages
        .filter(
          (m): m is { role: 'user' | 'assistant'; content: string } =>
            Boolean(m) &&
            (m.role === 'user' || m.role === 'assistant') &&
            typeof m.content === 'string' &&
            m.content.trim().length > 0
        )
        .slice(-MAX_MESSAGES)
    : [];

  if (incomingMessages.length === 0) {
    return NextResponse.json(
      { error: 'A coding prompt is required.' },
      { status: 400 }
    );
  }

  const userId = session.userId;
  const plan = resolvePlanId(session.plan || 'free');
  const requested = (body.model || 'auto').trim();

  const limits = await rateLimitsFor(plan);
  const rateLimit = checkRateLimit(`workspace:${userId}`, limits.requestsPerMinute, 60_000);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        error: `Rate limit exceeded (${limits.requestsPerMinute} requests/min). Retry in ${rateLimit.resetSeconds}s.`,
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(rateLimit.resetSeconds),
          'X-RateLimit-Limit': String(limits.requestsPerMinute),
          'X-RateLimit-Remaining': String(rateLimit.remaining),
          'X-RateLimit-Reset': String(rateLimit.resetSeconds),
        },
      }
    );
  }

  const model =
    requested === 'auto' || requested === 'aether-auto'
      ? await autoSelectModel({ prefersFree: plan === 'free' })
      : await resolveModel(requested);

  if (!model) {
    return NextResponse.json(
      { error: 'That model is not available right now. Pick another live model from the list.' },
      { status: 404 }
    );
  }

  if (!model.capabilities.includes('chat')) {
    return NextResponse.json(
      { error: `"${model.slug}" is not a chat/coding model.` },
      { status: 400 }
    );
  }

  const canUsePaid = planCanUsePaidModels(plan) || (await userHasWalletBalance(userId));
  if (!model.isFree && !canUsePaid) {
    return NextResponse.json(
      {
        error: `"${model.slug}" is a metered model. Upgrade your plan or top up your wallet to use it.`,
        code: 'model_upgrade_required',
        requiredPlan: 'pro',
      },
      { status: 402 }
    );
  }

  const contextBlock = buildWorkspaceContextBlock(body.files, body.activeFile, body.consoleLogs);
  const systemMessage = contextBlock
    ? `${CODING_SYSTEM_PROMPT}\n\n${contextBlock}`
    : CODING_SYSTEM_PROMPT;

  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    { role: 'system', content: systemMessage },
    ...incomingMessages,
  ];

  const estimate = estimateRequestTokens(messages);
  const { allowed, quota, limit } = await checkQuota(userId, plan, estimate);
  if (!allowed) {
    const message =
      limit === 'daily'
        ? "You have used today's token allowance for this plan. It resets at midnight UTC."
        : limit === 'signup'
          ? 'You have used the sign-up token grant. Choose a plan or top up your wallet to continue.'
          : 'Your monthly token allowance is used up. Upgrade your plan or add wallet credits to continue.';

    return NextResponse.json(
      {
        error: message,
        code: 'insufficient_quota',
        limit: limit ?? 'monthly',
        quota,
      },
      { status: 402 }
    );
  }

  const isAuto = requested === 'auto' || requested === 'aether-auto';
  const clampedTemp =
    typeof body.temperature === 'number' && Number.isFinite(body.temperature)
      ? Math.min(1.5, Math.max(0, body.temperature))
      : 0.2;
  const clampedMaxTokens =
    typeof body.maxTokens === 'number' && Number.isFinite(body.maxTokens)
      ? Math.min(16384, Math.max(256, Math.floor(body.maxTokens)))
      : 8192;

  const options = {
    temperature: clampedTemp,
    maxTokens: clampedMaxTokens,
    timeoutMs: 120_000,
    allowSubstitute: isAuto,
  };

  const encoder = new TextEncoder();
  const startedAt = Date.now();
  let provider = model.providerName;
  let upstream = model.upstreamModel;
  let failure: string | null = null;
  let upstreamFailure: string | null = null;
  let answer = '';
  let inputTokens = 0;
  let outputTokens = 0;

  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: unknown) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };

      send({ type: 'meta', model: model.slug });

      try {
        for await (const event of routeStream(model, messages, options as never)) {
          if (event.type === 'text' && (event.content || event.reasoning)) {
            if (event.content) {
              answer += event.content;
              send({ type: 'text', content: event.content });
            } else if (event.reasoning) {
              send({ type: 'reasoning', content: event.reasoning });
            }
          } else if (event.type === 'usage') {
            inputTokens = event.inputTokens ?? inputTokens;
            outputTokens = event.outputTokens ?? outputTokens;
            send({
              type: 'usage',
              inputTokens: event.inputTokens,
              outputTokens: event.outputTokens,
              totalTokens: event.totalTokens,
            });
          } else if (event.type === 'done') {
            if (event.provider) provider = event.provider;
            if (event.model) upstream = event.model;
          } else if (event.type === 'error') {
            failure = event.error || 'The request failed.';
            upstreamFailure = event.upstreamError || failure;
            send({ type: 'error', error: failure });
          }
        }
      } catch (err: unknown) {
        failure = (err as Error).message;
        upstreamFailure = failure;
        send({
          type: 'error',
          error: `Model "${model.slug}" returned an error and could not complete the coding request.`,
        });
      }

      const reported = inputTokens + outputTokens;
      const countedInput = reported > 0 ? inputTokens : estimate;
      const countedOutput = reported > 0 ? outputTokens : Math.ceil(answer.length / 4);
      const countedTotal = reported > 0 ? reported : countedInput + countedOutput;

      if (!failure) {
        send({
          type: 'done',
          model: model.slug,
          totalTokens: countedTotal,
        });
      }

      controller.close();

      await recordRequest({
        userId,
        apiKeyId: null,
        modelSlug: model.slug,
        provider,
        upstreamModel: upstream,
        status: failure ? 'FAILURE' : 'SUCCESS',
        statusCode: failure ? 502 : 200,
        latencyMs: Date.now() - startedAt,
        inputTokens: countedInput,
        outputTokens: countedOutput,
        totalTokens: countedTotal,
        errorMessage: upstreamFailure ?? failure ?? undefined,
        endpoint: '/api/workspace',
        conversationId: null,
      });
    },
  });

  return new NextResponse(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
