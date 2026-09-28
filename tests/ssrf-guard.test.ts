import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  isPrivateIPv4,
  isPrivateIPv6,
  isPrivateAddress,
  assertPublicUrl,
  safeFetchText,
  htmlToText,
} from '@/lib/security/ssrf-guard';

describe('isPrivateIPv4', () => {
  it('blocks loopback, RFC1918, link-local and metadata', () => {
    expect(isPrivateIPv4('127.0.0.1')).toBe(true);
    expect(isPrivateIPv4('127.255.255.254')).toBe(true);
    expect(isPrivateIPv4('10.0.0.1')).toBe(true);
    expect(isPrivateIPv4('172.16.0.1')).toBe(true);
    expect(isPrivateIPv4('172.31.255.254')).toBe(true);
    expect(isPrivateIPv4('192.168.1.1')).toBe(true);
    expect(isPrivateIPv4('169.254.169.254')).toBe(true);
    expect(isPrivateIPv4('0.0.0.0')).toBe(true);
  });

  it('blocks the CGNAT range 100.64.0.0/10 on octets 1-2', () => {
    // Regression: the guard read the third octet, so the real CGNAT range
    // slipped through while public 100.0.x.x was wrongly blocked.
    expect(isPrivateIPv4('100.64.0.0')).toBe(true);
    expect(isPrivateIPv4('100.64.0.1')).toBe(true);
    expect(isPrivateIPv4('100.100.1.1')).toBe(true);
    expect(isPrivateIPv4('100.127.255.255')).toBe(true);
  });

  it('does not over-block public space around the CGNAT range', () => {
    expect(isPrivateIPv4('100.63.0.1')).toBe(false);
    expect(isPrivateIPv4('100.128.0.1')).toBe(false);
    expect(isPrivateIPv4('100.0.64.0')).toBe(false);
    expect(isPrivateIPv4('100.0.100.0')).toBe(false);
    expect(isPrivateIPv4('100.1.2.3')).toBe(false);
    expect(isPrivateIPv4('8.8.8.8')).toBe(false);
    expect(isPrivateIPv4('1.1.1.1')).toBe(false);
  });

  it('blocks multicast and reserved space', () => {
    expect(isPrivateIPv4('224.0.0.1')).toBe(true);
    expect(isPrivateIPv4('239.255.255.255')).toBe(true);
    expect(isPrivateIPv4('255.255.255.255')).toBe(true);
    expect(isPrivateIPv4('240.0.0.1')).toBe(true);
  });

  it('rejects malformed input', () => {
    expect(isPrivateIPv4('999.1.1.1')).toBe(false);
    expect(isPrivateIPv4('1.2.3')).toBe(false);
    expect(isPrivateIPv4('not-an-ip')).toBe(false);
  });
});

describe('isPrivateIPv6', () => {
  it('blocks loopback, unspecified, link-local and unique-local', () => {
    expect(isPrivateIPv6('::1')).toBe(true);
    expect(isPrivateIPv6('::')).toBe(true);
    expect(isPrivateIPv6('fe80::1')).toBe(true);
    expect(isPrivateIPv6('fd00::1')).toBe(true);
    expect(isPrivateIPv6('fc00::1')).toBe(true);
    expect(isPrivateIPv6('ff02::1')).toBe(true);
  });

  it('maps IPv4-mapped and IPv4-compatible forms onto the v4 rules', () => {
    expect(isPrivateIPv6('::ffff:127.0.0.1')).toBe(true);
    expect(isPrivateIPv6('::ffff:10.0.0.1')).toBe(true);
    expect(isPrivateIPv6('::ffff:169.254.169.254')).toBe(true);
    expect(isPrivateIPv6('::ffff:8.8.8.8')).toBe(false);
    expect(isPrivateIPv6('::127.0.0.1')).toBe(true);
  });

  it('strips a zone index before matching', () => {
    expect(isPrivateIPv6('fe80::1%eth0')).toBe(true);
  });
});

describe('isPrivateAddress', () => {
  it('fails closed on anything that is not a real IP', () => {
    expect(isPrivateAddress('example.com')).toBe(true);
    expect(isPrivateAddress('')).toBe(true);
  });
});

describe('assertPublicUrl', () => {
  it('rejects non-http(s) schemes', async () => {
    await expect(assertPublicUrl('file:///etc/passwd')).rejects.toThrow(/http/i);
    await expect(assertPublicUrl('ftp://example.com')).rejects.toThrow(/http/i);
    await expect(assertPublicUrl('gopher://example.com')).rejects.toThrow(/http/i);
  });

  it('rejects malformed URLs', async () => {
    await expect(assertPublicUrl('not a url')).rejects.toThrow(/invalid/i);
  });

  it('rejects literal private addresses without a DNS lookup', async () => {
    await expect(assertPublicUrl('http://127.0.0.1/admin')).rejects.toThrow(/blocked/i);
    await expect(assertPublicUrl('http://[::1]/admin')).rejects.toThrow(/blocked/i);
    await expect(assertPublicUrl('http://169.254.169.254/latest/meta-data/')).rejects.toThrow(
      /blocked/i
    );
  });

  it('rejects local hostnames by name', async () => {
    await expect(assertPublicUrl('http://localhost:3000')).rejects.toThrow(/blocked/i);
    await expect(assertPublicUrl('http://app.localhost/')).rejects.toThrow(/blocked/i);
    await expect(assertPublicUrl('http://db.internal/')).rejects.toThrow(/blocked/i);
    await expect(assertPublicUrl('http://metadata.google.internal/')).rejects.toThrow(/blocked/i);
  });
});

describe('safeFetchText', () => {
  const realFetch = global.fetch;

  afterEach(() => {
    global.fetch = realFetch;
    vi.restoreAllMocks();
  });

  function mockFetch(handler: (url: string) => Response | Promise<Response>) {
    global.fetch = vi.fn(async (input: RequestInfo | URL) =>
      handler(typeof input === 'string' ? input : input.toString())
    ) as unknown as typeof fetch;
  }

  function redirect(location: string, status = 302) {
    return new Response(null, { status, headers: { location } });
  }

  it('fetches a public URL and returns truncated text', async () => {
    mockFetch(() => new Response('hello world', { status: 200 }));
    const res = await safeFetchText('https://example.com/');
    expect(res.status).toBe(200);
    expect(res.hostname).toBe('example.com');
    expect(res.text).toContain('hello world');
  });

  it('truncates the body to maxChars', async () => {
    mockFetch(() => new Response('x'.repeat(5000), { status: 200 }));
    const res = await safeFetchText('https://example.com/', { maxChars: 100 });
    expect(res.text).toHaveLength(100);
  });

  it('follows a redirect that stays on public space', async () => {
    mockFetch((url) =>
      url.includes('example.com')
        ? redirect('https://example.org/final')
        : new Response('arrived', { status: 200 })
    );
    const res = await safeFetchText('https://example.com/');
    expect(res.text).toContain('arrived');
    expect(res.finalUrl).toBe('https://example.org/final');
  });

  it('blocks a redirect into the private network', async () => {
    // The whole point of manual redirect handling: a public URL must not be
    // able to 302 into 127.0.0.1 after it has already been approved.
    mockFetch((url) =>
      url.startsWith('https://example.com') ? redirect('http://169.254.169.254/latest/meta-data/') : new Response('secret')
    );
    await expect(safeFetchText('https://example.com/')).rejects.toThrow(/blocked/i);
  });

  it('blocks a relative redirect that resolves to a private address', async () => {
    mockFetch((url) =>
      url.startsWith('https://example.com') ? redirect('http://localhost:8080/admin') : new Response('secret')
    );
    await expect(safeFetchText('https://example.com/')).rejects.toThrow(/blocked/i);
  });

  it('gives up after the redirect budget is exhausted', async () => {
    mockFetch(() => redirect('https://example.com/loop'));
    await expect(safeFetchText('https://example.com/', { maxRedirects: 2 })).rejects.toThrow(
      /too many redirects/i
    );
  });
});

describe('htmlToText', () => {
  it('drops script and style content', () => {
    const html = '<div>Hi<script>alert(1)</script><style>.a{}</style>there</div>';
    const text = htmlToText(html);
    expect(text).toContain('Hi');
    expect(text).toContain('there');
    expect(text).not.toContain('alert(1)');
    expect(text).not.toContain('.a{}');
  });

  it('decodes common entities and collapses whitespace', () => {
    const text = htmlToText('<p>a &amp; b &lt;c&gt; &quot;d&quot; &#39;e&#39;</p>');
    expect(text).toBe('a & b <c> "d" \'e\'');
  });
});
