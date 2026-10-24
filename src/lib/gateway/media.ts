import type { ProviderRecord } from './providers';

/**
 * The media routes.
 *
 * A gateway that serves text but not speech is half a gateway. Each kind of
 * media has its own endpoint, and the shape differs between providers, so
 * this is where the differences are absorbed.
 *
 * Two conventions are in the wild. The OpenAI one puts everything under
 * `/audio/speech`, `/audio/transcriptions` and `/images/generations`. The
 * gateway one puts speech and transcription on its own versioned routes and
 * takes the model in a header.
 *
 * Both are tried, in that order, so a provider serves whichever it has.
 */

/** The kinds of media the gateway can carry. */
export type MediaKind = 'speech' | 'transcription' | 'image' | 'video';

/** One way of asking a provider for a thing. */
export interface MediaCall {
  /** Where to send it. */
  url: string;
  /** Headers the provider needs beyond the bearer token. */
  headers: Record<string, string>;
  /** The body, in the provider's own shape. */
  body: unknown;
  /** Whether the body is a form rather than JSON. */
  form?: FormData;
}

/** What came back. */
export interface MediaResult {
  /** The audio, for a speech request. */
  audio?: Buffer;
  /** The text, for a transcription request. */
  text?: string;
  /** The images, base64 encoded. */
  images?: string[];
  /** The identifier of a job that is still running, for a video request. */
  id?: string;
  /** The job's status. */
  status?: string;
}

/** The protocol the gateway's own media routes speak. */
const GATEWAY_PROTOCOL_VERSION = '0.0.1';

/** The origin of a provider's base URL, without the version. */
function originOf(apiUrl: string | null | undefined): string {
  return (apiUrl || '').trim().replace(/\/v\d+\/?$/, '');
}

/** The base URL of a provider, without the chat route on the end. */
function baseOf(row: ProviderRecord): string {
  const chat = (row.apiUrl || '').replace(/\/chat\/completions\/?$/, '');
  return chat;
}

/**
 * The calls to try, in order, for one media request.
 *
 * The OpenAI shape comes first because it is the one a provider is most
 * likely to serve, and the gateway's own route second.
 */
export function mediaCalls(
  row: ProviderRecord,
  kind: MediaKind,
  input: {
    text?: string;
    voice?: string;
    format?: string;
    speed?: number;
    prompt?: string;
    size?: string;
    count?: number;
    audio?: { data: string; mediaType: string };
  },
  upstreamModel?: string
): MediaCall[] {
  const base = baseOf(row);
  const origin = originOf(row.apiUrl);
  // The model the caller asked for, as that backend names it. It is not the
  // backend's own default, which is what a text request sends.
  const model = upstreamModel || row.model;

  const bearer = { Authorization: `Bearer ${row.apiKey}` };

  if (kind === 'speech') {
    return [
      {
        url: `${base}/audio/speech`,
        headers: { 'Content-Type': 'application/json', ...bearer },
        body: {
          model,
          input: input.text,
          voice: input.voice,
          response_format: input.format,
          speed: input.speed,
        },
      },
      {
        url: `${origin}/v4/ai/speech-model`,
        headers: {
          'Content-Type': 'application/json',
          ...bearer,
          'ai-gateway-protocol-version': GATEWAY_PROTOCOL_VERSION,
          'ai-gateway-auth-method': 'bearer',
          'ai-model-id': model,
          'ai-speech-model-specification-version': 'v4',
        },
        body: {
          text: input.text,
          voice: input.voice,
          outputFormat: input.format,
          speed: input.speed,
        },
      },
    ];
  }

  if (kind === 'transcription') {
    const form = new FormData();
    form.append('model', model);
    form.append('file', new Blob([Buffer.from(input.audio?.data || '', 'base64')], {
      type: input.audio?.mediaType || 'audio/wav',
    }), 'audio.wav');

    return [
      {
        url: `${base}/audio/transcriptions`,
        headers: bearer,
        body: form,
        form: form,
      },
      {
        url: `${origin}/v4/ai/transcription-model`,
        headers: {
          'Content-Type': 'application/json',
          ...bearer,
          'ai-gateway-protocol-version': GATEWAY_PROTOCOL_VERSION,
          'ai-gateway-auth-method': 'bearer',
          'ai-model-id': model,
          'ai-transcription-model-specification-version': 'v4',
        },
        body: {
          audio: input.audio?.data,
          mediaType: input.audio?.mediaType || 'audio/wav',
        },
      },
    ];
  }

  if (kind === 'image') {
    return [
      {
        url: `${base}/images/generations`,
        headers: { 'Content-Type': 'application/json', ...bearer },
        body: {
          model,
          prompt: input.prompt,
          n: input.count,
          size: input.size,
        },
      },
      {
        url: `${origin}/v4/ai/image-model`,
        headers: {
          'Content-Type': 'application/json',
          ...bearer,
          'ai-gateway-protocol-version': GATEWAY_PROTOCOL_VERSION,
          'ai-gateway-auth-method': 'bearer',
          'ai-model-id': model,
          'ai-image-model-specification-version': 'v4',
        },
        body: {
          prompt: input.prompt,
          n: input.count,
          size: input.size,
          outputFormat: 'base64',
        },
      },
    ];
  }

  return [
    {
      url: `${base}/videos/generations`,
      headers: { 'Content-Type': 'application/json', ...bearer },
      body: { model, prompt: input.prompt },
    },
    {
      url: `${origin}/v4/ai/video-model/start`,
      headers: {
        'Content-Type': 'application/json',
        ...bearer,
        'ai-gateway-protocol-version': GATEWAY_PROTOCOL_VERSION,
        'ai-gateway-auth-method': 'bearer',
        'ai-model-id': model,
        'ai-video-model-specification-version': 'v4',
      },
      body: { prompt: input.prompt },
    },
  ];
}

/**
 * Reads a provider's answer into the gateway's shape.
 *
 * The two conventions answer differently. The OpenAI one returns the audio
 * as the response body and the images in `data`. The gateway one returns
 * everything as JSON, with the audio base64 encoded.
 */
export async function readMediaResult(
  kind: MediaKind,
  response: Response
): Promise<MediaResult> {
  const type = response.headers.get('content-type') || '';

  // Binary audio comes straight back.
  if (kind === 'speech' && !type.includes('application/json')) {
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length === 0) return {};
    return { audio: buffer };
  }

  const text = await response.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return {};
  }

  if (kind === 'speech') {
    const audio = json.audio;
    if (typeof audio !== 'string' || !audio) return {};
    return { audio: Buffer.from(audio, 'base64') };
  }

  if (kind === 'transcription') {
    const transcript = json.text;
    return { text: typeof transcript === 'string' ? transcript : '' };
  }

  if (kind === 'image') {
    const data = Array.isArray(json.data) ? json.data : [];
    const images: string[] = [];
    for (const item of data) {
      const entry = item as { b64_json?: string; url?: string };
      if (typeof entry.b64_json === 'string') images.push(entry.b64_json);
    }
    return { images };
  }

  const id = typeof json.id === 'string' ? json.id : undefined;
  const status = typeof json.status === 'string' ? json.status : undefined;
  return { id, status };
}
