import { NextRequest, NextResponse } from 'next/server';
import { GATEWAY_CONFIG } from '@/lib/ai/config';
import { guardExpensiveRequest, upstreamError } from '@/lib/security/request-guard';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Whisper-class models reject large uploads; cap before spending on them. */
const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const ALLOWED_AUDIO_TYPES = ['audio/', 'video/webm', 'application/octet-stream'];

function isAllowedAudioType(type: string): boolean {
  return ALLOWED_AUDIO_TYPES.some((t) => type.startsWith(t));
}

export async function POST(req: NextRequest) {
  try {
    // Transcription is billed per minute of audio and was previously open, so it
    // was an unmetered way to spend on our provider key.
    const guard = await guardExpensiveRequest(req, { label: 'transcribe', limit: 20 });
    if (!guard.ok) return guard.response;

    const gatewayKey = process.env.AI_GATEWAY_API_KEY || GATEWAY_CONFIG.transcribe.apiKey;
    const useGateway = Boolean(gatewayKey);

    if (!useGateway && !process.env.GROQ_API_KEY) {
      return NextResponse.json(
        { error: 'Transcription is not configured.' },
        { status: 501 }
      );
    }

    const form = await req.formData();
    const file = form.get('file');
    if (!file || !(file instanceof Blob)) {
      return NextResponse.json({ error: 'An audio file is required.' }, { status: 400 });
    }

    if (file.size > MAX_AUDIO_BYTES) {
      return NextResponse.json(
        { error: 'Audio file is too large (25 MB maximum).' },
        { status: 413 }
      );
    }

    if (file.type && !isAllowedAudioType(file.type)) {
      return NextResponse.json(
        { error: 'Unsupported file type. Upload an audio file.' },
        { status: 415 }
      );
    }

    const apiUrl = useGateway
      ? GATEWAY_CONFIG.transcribe.apiUrl
      : 'https://api.groq.com/openai/v1/audio/transcriptions';
    const apiKey = useGateway ? gatewayKey : process.env.GROQ_API_KEY || '';
    const model = useGateway
      ? GATEWAY_CONFIG.transcribe.model
      : process.env.GROQ_WHISPER_MODEL || 'whisper-large-v3-turbo';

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
      return upstreamError('Transcription', res, await res.text().catch(() => ''));
    }

    const data = await res.json();
    return NextResponse.json({
      text: data.text || '',
      provider: useGateway ? 'gateway' : 'groq',
      model,
    });
  } catch (err: unknown) {
    console.error('[Transcribe] failed:', (err as Error).message);
    return NextResponse.json({ error: 'Transcription is unavailable.' }, { status: 500 });
  }
}
