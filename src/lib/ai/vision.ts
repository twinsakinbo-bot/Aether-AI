import { VISION_CONFIG } from './config';

export function isVisionConfigured(): boolean {
  return Boolean(VISION_CONFIG.apiKey && VISION_CONFIG.apiKey.trim().length > 0);
}

export interface VisionResult {
  description: string;
  model: string;
}

export async function describeImage(dataUrl: string, prompt?: string): Promise<VisionResult> {
  const apiKey = VISION_CONFIG.apiKey;
  if (!apiKey) {
    throw new Error('Vision model is not configured. Set OPENROUTER_API_KEY.');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);

  try {
    const res = await fetch(VISION_CONFIG.apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: VISION_CONFIG.model,
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text:
                  prompt ||
                  'Describe this image in detail. If it contains text, transcribe it. Be precise and factual.',
              },
              { type: 'image_url', image_url: { url: dataUrl } },
            ],
          },
        ],
        max_tokens: 1024,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Vision request failed (${res.status}): ${text.slice(0, 200)}`);
    }

    const data = await res.json();
    const description = data.choices?.[0]?.message?.content || '';
    return { description, model: VISION_CONFIG.model };
  } finally {
    clearTimeout(timeout);
  }
}