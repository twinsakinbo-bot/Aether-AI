import { vendorHue, vendorInitials } from './vendors';

/**
 * Provider logo resolver for admin management.
 *
 * Resolves a visual mark for backends:
 * 1. An explicit logo URL configured on the provider row.
 * 2. LobeHub icon library CDN matching the provider name or alias.
 * 3. Domain favicon derived from the provider's API URL.
 * 4. Distinct monogram with stable hue as a reliable fallback.
 */

const LOBEHUB_ICONS: Record<string, string> = {
  vercel: 'vercel',
  openrouter: 'openrouter',
  groq: 'groq',
  cerebras: 'cerebras',
  cloudflare: 'cloudflare',
  openai: 'openai',
  anthropic: 'claude',
  claude: 'claude',
  gemini: 'gemini',
  google: 'google',
  sambanova: 'sambanova',
  github: 'github',
  mistral: 'mistral',
  deepseek: 'deepseek',
  nvidia: 'nvidia',
  nividia: 'nvidia',
  ollama: 'ollama',
  cohere: 'cohere',
  together: 'together',
  fireworks: 'fireworks',
  fal: 'fal',
  replicate: 'replicate',
  xai: 'grok',
  qwen: 'qwen',
  moonshot: 'moonshot',
  minimax: 'minimax',
  zhipu: 'zhipu',
  huggingface: 'huggingface',
  hf: 'huggingface',
  pollinations: 'pollinations',
  pollinationsai: 'pollinations',
};

export function extractDomain(urlStr: string | null | undefined): string | null {
  if (!urlStr) return null;
  try {
    const parsed = new URL(urlStr);
    return parsed.hostname;
  } catch {
    const match = urlStr.match(/^https?:\/\/([^/:]+)/i);
    return match ? match[1] : null;
  }
}

export interface ResolvedProviderLogo {
  url: string | null;
  type: 'image' | 'monogram';
  initials: string;
  hue: number;
}

export function resolveProviderLogo(
  name: string,
  displayName: string,
  apiUrl?: string | null,
  logoUrl?: string | null
): ResolvedProviderLogo {
  const cleanName = (name || '').toLowerCase().trim();
  const cleanDisplay = (displayName || '').trim();
  const initials = vendorInitials(cleanDisplay || cleanName);
  const hue = vendorHue(cleanDisplay || cleanName);

  // 1. Explicit logo configured by operator
  if (logoUrl && logoUrl.trim()) {
    return { url: logoUrl.trim(), type: 'image', initials, hue };
  }

  // 2. LobeHub icons CDN
  const lobehubSlug = LOBEHUB_ICONS[cleanName];
  if (lobehubSlug) {
    return {
      url: `https://unpkg.com/@lobehub/icons-static-svg@latest/icons/${lobehubSlug}.svg`,
      type: 'image',
      initials,
      hue,
    };
  }

  // 3. Domain favicon from apiUrl
  const domain = extractDomain(apiUrl);
  if (domain && !domain.includes('localhost') && !domain.includes('127.0.0.1')) {
    return {
      url: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`,
      type: 'image',
      initials,
      hue,
    };
  }

  // 4. Monogram fallback
  return { url: null, type: 'monogram', initials, hue };
}
