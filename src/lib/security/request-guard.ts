import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, getClientIp } from './rate-limiter';
import { resolveSession, type Session } from '../auth/session';
import { getQuota } from '../gateway/usage';

/**
 * Guards for endpoints that spend money.
 *
 * Every route that proxies a paid upstream provider on the caller's behalf
 * goes through this, so the policy is the same everywhere instead of each
 * route re-implementing it, or forgetting it:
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

  // Authenticated callers are limited per account so IP rotation cannot bypass
  // the cap. Guests are keyed on clientIp (never a freshly minted guestId).
  const rateKey = session.userId || clientIp;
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

  if (enforceQuota && session.userId) {
    // The gateway's own metering, so a guard on a paid route and the gateway
    // itself read the same allowance.
    const quota = await getQuota(session.userId, session.plan || 'free');
    const exhaustedMonthly = quota.remainingTokens !== null && quota.remainingTokens <= 0;
    const exhaustedDaily = quota.remainingDailyTokens !== null && quota.remainingDailyTokens <= 0;
    const exhaustedSignup = quota.remainingSignupTokens !== null && quota.remainingSignupTokens <= 0;
    if (exhaustedMonthly || exhaustedDaily || exhaustedSignup) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            error: exhaustedDaily
              ? "You have reached today's token ceiling for your plan."
              : 'You have reached your plan limit. Upgrade to continue.',
            code: 'plan_limit',
            entitlements: { ...quota, remaining: { tokens: quota.remainingTokens } },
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
