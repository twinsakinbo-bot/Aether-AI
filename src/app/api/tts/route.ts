import { NextRequest, NextResponse } from 'next/server';
import { GATEWAY_CONFIG } from '@/lib/ai/config';
import { guardExpensiveRequest, upstreamError } from '@/lib/security/request-guard';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** TTS is billed per character of audio, so the text length is capped. */
const MAX_TTS_CHARS = 4000;

export async function POST(req: NextRequest) {
  try {
    // TTS proxies a paid provider on the caller's behalf and was previously
    // open, so a single script could drive unbounded spend on our key.
    const guard = await guardExpensiveRequest(req, { label: 'tts', limit: 20 });
    if (!guard.ok) return guard.response;

    const gatewayKey = process.env.AI_GATEWAY_API_KEY || GATEWAY_CONFIG.tts.apiKey;
    if (!gatewayKey) {
      return NextResponse.json(
        { error: 'Text-to-speech is not configured.' },
        { status: 501 }
      );
    }

    const { text, voice } = await req.json().catch(() => ({}));
    if (!text || typeof text !== 'string') {
      return NextResponse.json({ error: 'Text is required.' }, { status: 400 });
    }

    if (text.length > MAX_TTS_CHARS) {
      return NextResponse.json(
        { error: `Text must be ${MAX_TTS_CHARS} characters or fewer.` },
        { status: 400 }
      );
    }

    const voiceName = typeof voice === 'string' && voice.trim() ? voice.trim() : GATEWAY_CONFIG.tts.voice;

    const res = await fetch(GATEWAY_CONFIG.tts.apiUrl, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${gatewayKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: GATEWAY_CONFIG.tts.model,
        input: text,
        voice: voiceName,
        response_format: 'mp3',
      }),
    });

    if (!res.ok) {
      // Previously this returned the raw upstream body to the caller.
      return upstreamError('Text-to-speech', res, await res.text().catch(() => ''));
    }

    const audioBuffer = await res.arrayBuffer();
    return new NextResponse(audioBuffer, {
      headers: {
        'Content-Type': 'audio/mpeg',
        'Content-Disposition': 'attachment; filename="speech.mp3"',
      },
    });
  } catch (err: unknown) {
    console.error('[TTS] failed:', (err as Error).message);
    return NextResponse.json({ error: 'Text-to-speech is unavailable.' }, { status: 500 });
  }
}
