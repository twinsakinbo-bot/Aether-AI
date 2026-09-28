import { NextRequest, NextResponse } from 'next/server';
import { GATEWAY_CONFIG } from '@/lib/ai/config';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const gatewayKey = process.env.AI_GATEWAY_API_KEY || GATEWAY_CONFIG.tts.apiKey;
    if (!gatewayKey) {
      return NextResponse.json(
        { error: 'Text-to-speech is not configured. Set AI_GATEWAY_API_KEY.' },
        { status: 501 }
      );
    }

    const { text, voice } = await req.json();
    if (!text || typeof text !== 'string') {
      return NextResponse.json({ error: 'Text is required.' }, { status: 400 });
    }

    const voiceName = voice || GATEWAY_CONFIG.tts.voice;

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
      const text = await res.text().catch(() => '');
      return NextResponse.json(
        { error: `TTS failed (${res.status}): ${text.slice(0, 200)}` },
        { status: res.status }
      );
    }

    const audioBuffer = await res.arrayBuffer();
    return new NextResponse(audioBuffer, {
      headers: {
        'Content-Type': 'audio/mpeg',
        'Content-Disposition': 'attachment; filename="speech.mp3"',
      },
    });
  } catch (err: unknown) {
    const error = err as Error;
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
