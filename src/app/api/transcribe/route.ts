import { NextRequest, NextResponse } from 'next/server';
import { GATEWAY_CONFIG } from '@/lib/ai/config';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const gatewayKey = process.env.AI_GATEWAY_API_KEY || GATEWAY_CONFIG.transcribe.apiKey;
    
    const useGateway = Boolean(gatewayKey);
    
    if (!useGateway) {
      const groqKey = process.env.GROQ_API_KEY;
      if (!groqKey) {
        return NextResponse.json(
          { error: 'Transcription is not configured. Set AI_GATEWAY_API_KEY or GROQ_API_KEY.' },
          { status: 501 }
        );
      }
    }

    const form = await req.formData();
    const file = form.get('file');
    if (!file || !(file instanceof Blob)) {
      return NextResponse.json({ error: 'An audio file is required.' }, { status: 400 });
    }

    let apiUrl, apiKey, model;
    
    if (useGateway) {
      apiUrl = GATEWAY_CONFIG.transcribe.apiUrl;
      apiKey = gatewayKey;
      model = GATEWAY_CONFIG.transcribe.model;
    } else {
      apiUrl = 'https://api.groq.com/openai/v1/audio/transcriptions';
      apiKey = process.env.GROQ_API_KEY || '';
      model = process.env.GROQ_WHISPER_MODEL || 'whisper-large-v3-turbo';
    }

    const upstream = new FormData();
    upstream.append('file', file, 'audio.webm');
    upstream.append('model', model);
    upstream.append('response_format', 'json');

    const res = await fetch(apiUrl, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: upstream,
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      return NextResponse.json(
        { error: `Transcription failed (${res.status}): ${text.slice(0, 200)}` },
        { status: res.status }
      );
    }

    const data = await res.json();
    return NextResponse.json({ 
      text: data.text || '',
      provider: useGateway ? 'gateway' : 'groq',
      model,
    });
  } catch (err: unknown) {
    const error = err as Error;
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
