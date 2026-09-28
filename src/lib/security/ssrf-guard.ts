import dns from 'dns/promises';
import net from 'net';

/**
 * SSRF guard for server-side URL fetches.
 *
 * The original check only matched a handful of literal hostnames
 * (`localhost`, `10.*`, `192.168.*`). That missed 172.16.0.0/12, IPv6 loopback
 * and link-local, IPv4-mapped IPv6, cloud metadata (169.254.169.254 was covered
 * by prefix but the rest was not), and — most importantly — DNS names that
 * resolve to private space. It also ignored redirects entirely, so a public URL
 * could 302 into the internal network after the check had passed.
 *
 * This resolves the hostname, validates every returned address, and re-checks
 * on redirect.
 */

const MAX_REDIRECTS = 3;
const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n > 255) return null;
    value = value * 256 + n;
  }
  return value;
}

/** True for loopback, private, link-local, CGNAT, multicast, reserved. */
export function isPrivateIPv4(ip: string): boolean {
  const n = ipv4ToInt(ip);
  if (n === null) return false;

  if (ip === '0.0.0.0') return true;
  if ((n >>> 24) === 127) return true; // 127.0.0.0/8 loopback
  if ((n >>> 24) === 10) return true; // 10.0.0.0/8
  if ((n >>> 16) === 0xac10) return true; // 172.16.0.0/12  <-- was missing
  if ((n >>> 16) === 0xc0a8) return true; // 192.168.0.0/16
  if ((n >>> 16) === 0xa9fe) return true; // 169.254.0.0/16 link-local + metadata
  // 100.64.0.0/10 CGNAT (RFC 6598). The range is fixed by octets 1-2, so the
  // second octet is (n >>> 16) & 0xff -- reading the *third* octet checked the
  // wrong range entirely: it missed 100.64/10 and blocked public 100.0.x.x.
  const secondOctet = (n >>> 16) & 0xff;
  if ((n >>> 24) === 100 && secondOctet >= 64 && secondOctet <= 127) return true;
  if ((n >>> 20) === 0xac1) return true; // 172.31/16 covered by the /12 above
  if ((n >>> 16) === 0xa9c0) return true; // 169.192/16 (non-standard)
  // 224.0.0.0/4 multicast = 224.0.0.0 - 239.255.255.255, i.e. top nibble 0xe.
  // The old mask (n >>> 4) === 0xe000000 is a /8 and only matched 224.x.x.x.
  if ((n >>> 28) === 0xe) return true;
  if (n >= 0xf0000000) return true; // 240.0.0.0/4 reserved + 255.255.255.255

  return false;
}

export function isPrivateIPv6(ip: string): boolean {
  const addr = ip.toLowerCase().split('%')[0]; // strip zone id
  if (addr === '::1' || addr === '::') return true;
  // IPv4-mapped (::ffff:127.0.0.1) and IPv4-compatible (::127.0.0.1) forms
  const mapped = addr.match(/^::(?:ffff:)?(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateIPv4(mapped[1]);
  if (addr.startsWith('fe80')) return true; // link-local
  if (/^f[cd]/.test(addr)) return true; // unique local fc00::/7
  if (addr.startsWith('ff')) return true; // multicast
  return false;
}

export function isPrivateAddress(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) return isPrivateIPv4(ip);
  if (version === 6) return isPrivateIPv6(ip);
  return true; // not a real IP — fail closed
}

/** Rejects obvious local names before we spend a DNS round trip on them. */
function isBlockedHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/\.$/, '');
  if (h === 'localhost' || h.endsWith('.localhost')) return true;
  if (h === 'metadata.google.internal' || h.endsWith('.internal')) return true;
  if (h.endsWith('.local') || h.endsWith('.internal') || h.endsWith('.home.arpa')) return true;
  return false;
}

/**
 * Validates a URL's scheme and every address it resolves to.
 * Throws with a user-safe reason when the target is not publicly routable.
 */
export async function assertPublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL.');
  }

  if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
    throw new Error('Only http and https URLs are allowed.');
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, '');
  if (isBlockedHostname(hostname)) {
    throw new Error('Local and private network addresses are blocked.');
  }

  // Literal IP: validate directly, no DNS needed.
  if (net.isIP(hostname)) {
    if (isPrivateAddress(hostname)) {
      throw new Error('Local and private network addresses are blocked.');
    }
    return parsed;
  }

  let addresses: string[];
  try {
    const records = await dns.lookup(hostname, { all: true });
    addresses = records.map((r) => r.address);
  } catch {
    throw new Error('Could not resolve that hostname.');
  }

  if (addresses.length === 0) {
    throw new Error('Could not resolve that hostname.');
  }

  // Every address must be public — a single private answer means a rebinding attempt.
  for (const address of addresses) {
    if (isPrivateAddress(address)) {
      throw new Error('Local and private network addresses are blocked.');
    }
  }

  return parsed;
}

export interface SafeFetchOptions {
  timeoutMs?: number;
  maxRedirects?: number;
  maxChars?: number;
  userAgent?: string;
}

/**
 * Follows redirects manually, re-validating the target of every hop so a public
 * URL cannot bounce into the private network.
 */
export async function safeFetchText(
  rawUrl: string,
  options: SafeFetchOptions = {}
): Promise<{ status: number; hostname: string; text: string; finalUrl: string }> {
  const timeoutMs = options.timeoutMs ?? 8000;
  const maxRedirects = options.maxRedirects ?? MAX_REDIRECTS;
  const maxChars = options.maxChars ?? 6000;

  let currentUrl = rawUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const parsed = await assertPublicUrl(currentUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let res: Response;
    try {
      res = await fetch(parsed.toString(), {
        signal: controller.signal,
        redirect: 'manual',
        headers: { 'User-Agent': options.userAgent || 'AetherBot/1.0' },
      });
    } finally {
      clearTimeout(timer);
    }

    const isRedirect = res.status >= 300 && res.status < 400;
    const location = res.headers.get('location');

    if (isRedirect && location) {
      // Drain so the socket can be reused, then re-validate the next hop.
      await res.text().catch(() => '');
      if (hop === maxRedirects) {
        throw new Error('Too many redirects.');
      }
      currentUrl = new URL(location, parsed).toString();
      continue;
    }

    const body = await res.text();
    return {
      status: res.status,
      hostname: parsed.hostname,
      text: body.slice(0, maxChars),
      finalUrl: parsed.toString(),
    };
  }

  throw new Error('Too many redirects.');
}

/** Strips markup so a fetched page becomes readable text for the model. */
export function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}
