/**
 * Rate limiting with a real client identity.
 *
 * The original implementation keyed on `req.headers.get('x-forwarded-for')`,
 * which the caller fully controls. Sending a different value on every request
 * reset the counter, so the limit provided no protection at all. Entries were
 * also never evicted, so the map grew without bound and a burst of forged
 * headers was a cheap memory-exhaustion attack.
 *
 * Fix: derive the key from the address that actually owns the socket, honour a
 * forwarded header only when we are genuinely behind a trusted proxy, and sweep
 * expired records so the map stays bounded.
 */

interface RateLimitRecord {
  count: number;
  resetAt: number;
  /** Bounded memory: the sweep drops anything past the cap. */
  lastSeen: number;
}

const rateLimitMap = new Map<string, RateLimitRecord>();
const MAX_ENTRIES = 10_000;
let lastSweep = 0;
const SWEEP_INTERVAL_MS = 60_000;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetSeconds: number;
  limit: number;
}

/**
 * Only trust X-Forwarded-For when the request actually arrived from an
 * infrastructure proxy. In local/dev and direct-to-node deployments the header
 * is attacker-controlled, so it is ignored.
 */
function trustingProxy(): boolean {
  const configured = process.env.TRUST_PROXY?.trim().toLowerCase();
  if (configured === 'true') return true;
  if (configured === 'false') return false;
  // Vercel and friends sit behind a managed proxy; the deployment sets the flag.
  return Boolean(process.env.VERCEL);
}

/**
 * Enforces the hard entry cap. This MUST run on every insert, not inside the
 * throttled sweep: the sweep only fires once a minute, so a fast flood of
 * forged identities could grow the map without bound in between and exhaust
 * memory. Evicting the oldest entries is O(n log n), so it only runs once the
 * cap is actually exceeded.
 */
function enforceCap(): void {
  const excess = rateLimitMap.size - MAX_ENTRIES;
  if (excess <= 0) return;
  const byAge = [...rateLimitMap.entries()].sort((a, b) => a[1].lastSeen - b[1].lastSeen);
  for (let i = 0; i < excess && i < byAge.length; i++) {
    rateLimitMap.delete(byAge[i][0]);
  }
}

/** Throttled expiry of stale records. Cheap; safe to skip between sweeps. */
function sweep(now: number): void {
  if (now - lastSweep < SWEEP_INTERVAL_MS) return;
  lastSweep = now;
  for (const [key, record] of rateLimitMap) {
    if (now > record.resetAt) rateLimitMap.delete(key);
  }
}

/**
 * Resolves the caller's address from the raw Node request.
 *
 * Prefers the socket's own remote address, which cannot be spoofed. This is the
 * identity the limiter and metering both key on.
 */
export function getClientIp(req: {
  headers: { get(name: string): string | null };
  socket?: { remoteAddress?: string } | null;
}): string {
  const socketAddress = req.socket?.remoteAddress;
  if (socketAddress) {
    // Normalize IPv4-mapped IPv6 (::ffff:1.2.3.4) so it matches the IPv4 form.
    const normalized = socketAddress.replace(/^::ffff:/, '');
    if (!trustingProxy()) return normalized;
  }

  if (trustingProxy()) {
    const edgeIp =
      req.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() ||
      req.headers.get('cf-connecting-ip')?.trim();
    if (edgeIp) return edgeIp;

    const forwarded = req.headers.get('x-forwarded-for');
    if (forwarded) {
      // Left-most entry is the original client as recorded by the edge proxy.
      const first = forwarded.split(',')[0]?.trim();
      if (first) return first;
    }
    const realIp = req.headers.get('x-real-ip')?.trim();
    if (realIp) return realIp;
  }

  return socketAddress?.replace(/^::ffff:/, '') || 'unknown';
}

export function checkRateLimit(
  identifier: string,
  limit: number = 15,
  windowMs: number = 60_000
): RateLimitResult {
  if (!Number.isFinite(limit) || limit <= 0) {
    return {
      allowed: false,
      remaining: 0,
      resetSeconds: Math.max(1, Math.ceil(windowMs / 1000)),
      limit: Math.max(0, Number.isFinite(limit) ? limit : 0),
    };
  }

  const now = Date.now();
  sweep(now);

  const record = rateLimitMap.get(identifier);

  if (!record || now > record.resetAt) {
    rateLimitMap.set(identifier, { count: 1, resetAt: now + windowMs, lastSeen: now });
    enforceCap();
    return {
      allowed: true,
      remaining: Math.max(0, limit - 1),
      resetSeconds: Math.ceil(windowMs / 1000),
      limit,
    };
  }

  if (record.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      resetSeconds: Math.max(1, Math.ceil((record.resetAt - now) / 1000)),
      limit,
    };
  }

  record.count += 1;
  record.lastSeen = now;
  return {
    allowed: true,
    remaining: Math.max(0, limit - record.count),
    resetSeconds: Math.ceil((record.resetAt - now) / 1000),
    limit,
  };
}

/** Clears all state. Exposed for tests. */
export function resetRateLimits(): void {
  rateLimitMap.clear();
  lastSweep = 0;
}

export function rateLimitSize(): number {
  return rateLimitMap.size;
}
