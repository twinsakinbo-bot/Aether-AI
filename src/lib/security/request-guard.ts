import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, getClientIp } from './rate-limiter';
import { resolveSession, type Session } from '../auth/session';
import { getEntitlements, isOverLimit, remainingQuota } from '../usage/metering';

/**
 * Guards for endpoints that spend money.
 *
 * `/api/chat` was the only rate-limited route in the application. TTS,
 * transcription, and billing checkout all sat completely open, while all three
 * proxy a paid upstream provider on the caller's behalf. Unauthenticated, a
 * single script could drive unbounded spend on the deployment's keys with no
 * throttle, no identity, and no quota.
 *
 * This centralises the policy so every expensive route gets the same treatment
 * instead of each one re-implementing (or forgetting) it:
 *   - a per-identity rate limit keyed on the session owner, not just the IP, so
 *     one abusive host does not lock out a whole NAT'd office and one user
 *     cannot bypass the limit by rotating addresses
 *   - a plan quota check for authenticated callers
 *   - a sanitised error body, since echoing raw provider errors leaks upstream
 *     detail and sometimes request contents
 */

export interface GuardOptions {
  /** Requests allowed per window, per identity. */
  limit: number;
  windowMs?: number;
  /** Meter the request against the caller's plan quota. */
  enforceQuota?: boolean;
  /** Require a signed-in account; guests get 401. */
  requireAuth?: boolean;
  /** Human label used in error messages. */
  label: string;
}

export interface GuardResult {
  session: Session;
  clientIp: string;
}

export async function guardExpensiveRequest(
  req: NextRequest,
  options: GuardOptions
): Promise<{ ok: true; result: GuardResult } | { ok: false; response: NextResponse }> {
  const { limit, windowMs = 60_000, enforceQuota = true, requireAuth = false, label } = options;

  const clientIp = getClientIp(req as unknown as Parameters<typeof getClientIp>[0]);
  const session = await resolveSession(req);

  if (requireAuth && !session.userId) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Authentication required' }, { status: 401 }),
    };
  }

  // Rate limit on the owner key when we have one, falling back to the socket
  // address. Keying on the owner means a user behind a changing IP keeps their
  // own limit, and it cannot be reset by rotating a forged header.
  const rateKey = session.userId || session.guestId || clientIp;
  const rateLimit = checkRateLimit(`${label}:${rateKey}`, limit, windowMs);

  if (!rateLimit.allowed) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: `Rate limit exceeded. Please wait ${rateLimit.resetSeconds} seconds before trying again.`,
          code: 'rate_limited',
          resetSeconds: rateLimit.resetSeconds,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(rateLimit.resetSeconds) },
        }
      ),
    };
  }

  if (enforceQuota) {
    const entitlements = await getEntitlements(session);
    if (isOverLimit(entitlements)) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            error: 'You have reached your plan limit. Upgrade to continue.',
            code: 'plan_limit',
            entitlements: { ...entitlements, remaining: remainingQuota(entitlements) },
          },
          { status: 402 }
        ),
      };
    }
  }

  return { ok: true, result: { session, clientIp } };
}

/**
 * Turns an upstream provider failure into a safe client response.
 *
 * Provider error bodies can contain the request payload, internal ids, and
 * occasionally credential fragments. None of that should reach an end user, and
 * a caller must not be able to reflect arbitrary upstream text back into the UI.
 */
export function upstreamError(label: string, res: Response, detail: string): NextResponse {
  console.warn(`[${label}] upstream failure ${res.status}: ${detail.slice(0, 300)}`);
  return NextResponse.json(
    { error: `${label} is temporarily unavailable. Please try again.` },
    { status: res.status === 429 ? 429 : 502 }
  );
}
