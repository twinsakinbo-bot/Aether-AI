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
  /** The finished video, once a job completes. A data URL or an https link. */
  video?: string;
}

/** The protocol the gateway's own media routes speak. */
const GATEWAY_PROTOCOL_VERSION = '0.0.1';

/** The origin of a provider's base URL, without any path or version. */
function originOf(apiUrl: string | null | undefined): string {
  const trimmed = (apiUrl || '').trim();
  if (!trimmed) return '';
  try {
    return new URL(trimmed).origin;
  } catch {
    return trimmed.replace(/\/chat\/completions\/?$/, '').replace(/\/v\d+\/?$/, '');
  }
}

/** The base URL of a provider, without the chat route on the end. */
function baseOf(row: ProviderRecord): string {
  const chat = (row.apiUrl || '').trim().replace(/\/+$/, '').replace(/\/chat\/completions\/?$/, '');
  return chat;
}

function extensionForAudioMime(mediaType: string): string {
  const lower = mediaType.toLowerCase();
  if (lower.includes('mpeg') || lower.includes('mp3')) return 'mp3';
  if (lower.includes('webm')) return 'webm';
  if (lower.includes('ogg') || lower.includes('opus')) return 'ogg';
  if (lower.includes('mp4') || lower.includes('m4a')) return 'm4a';
  if (lower.includes('flac')) return 'flac';
  if (lower.includes('aac')) return 'aac';
  return 'wav';
}

function resolveImageDimensions(rawSize?: string): string {
  const clean = (rawSize || '').trim();
  if (/^\d{2,4}x\d{2,4}$/i.test(clean)) {
    return clean.toLowerCase();
  }
  if (clean === '16:9') return '1280x720';
  if (clean === '9:16') return '720x1280';
  if (clean === '4:3') return '1024x768';
  if (clean === '3:4') return '768x1024';
  return '1024x1024';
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

  const bearer: Record<string, string> = row.apiKey
    ? { Authorization: `Bearer ${row.apiKey}` }
    : {};

  if (kind === 'speech') {
    const calls: MediaCall[] = [];
    if (base) {
      calls.push({
        url: `${base}/audio/speech`,
        headers: { 'Content-Type': 'application/json', ...bearer },
        body: {
          model,
          input: input.text,
          voice: input.voice || 'alloy',
          response_format: input.format || 'mp3',
          ...(typeof input.speed === 'number' ? { speed: input.speed } : {}),
        },
      });
    }
    if (origin) {
      calls.push({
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
          voice: input.voice || 'alloy',
          outputFormat: input.format || 'mp3',
          ...(typeof input.speed === 'number' ? { speed: input.speed } : {}),
        },
      });
    }
    return calls;
  }

  if (kind === 'transcription') {
    const mediaType = input.audio?.mediaType || 'audio/wav';
    const ext = extensionForAudioMime(mediaType);
    const form = new FormData();
    form.append('model', model);
    form.append(
      'file',
      new Blob([Buffer.from(input.audio?.data || '', 'base64')], { type: mediaType }),
      `audio.${ext}`
    );

    const calls: MediaCall[] = [];
    if (base) {
      calls.push({
        url: `${base}/audio/transcriptions`,
        headers: bearer,
        body: form,
        form,
      });
    }
    if (origin) {
      calls.push({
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
          mediaType,
        },
      });
    }
    return calls;
  }

  if (kind === 'image') {
    const size = resolveImageDimensions(input.size);
    const calls: MediaCall[] = [];

    if (base) {
      calls.push({
        url: `${base}/images/generations`,
        headers: { 'Content-Type': 'application/json', ...bearer },
        body: {
          model,
          prompt: input.prompt,
          n: input.count || 1,
          size,
        },
      });
    }
    if (origin) {
      calls.push({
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
          n: input.count || 1,
          size,
          outputFormat: 'base64',
        },
      });
    }

    return calls;
  }

  const videoCalls: MediaCall[] = [];
  if (base) {
    videoCalls.push({
      url: `${base}/videos/generations`,
      headers: { 'Content-Type': 'application/json', ...bearer },
      body: {
        model,
        prompt: input.prompt,
        ...(input.size ? { size: input.size } : {}),
      },
    });
  }
  if (origin) {
    videoCalls.push({
      url: `${origin}/v4/ai/video-model/start`,
      headers: {
        'Content-Type': 'application/json',
        ...bearer,
        'ai-gateway-protocol-version': GATEWAY_PROTOCOL_VERSION,
        'ai-gateway-auth-method': 'bearer',
        'ai-model-id': model,
        'ai-video-model-specification-version': 'v4',
      },
      body: {
        prompt: input.prompt,
        ...(input.size ? { size: input.size } : {}),
      },
    });
  }
  return videoCalls;
}

export async function readMediaResult(
  kind: MediaKind,
  response: Response
): Promise<MediaResult> {
  const type = (response.headers.get('content-type') || '').toLowerCase();

  // Binary audio comes straight back (reject HTML/text error pages served as 200).
  if (kind === 'speech' && (type.startsWith('audio/') || type.startsWith('application/octet-stream'))) {
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length === 0) return {};
    return { audio: buffer };
  }

  // Binary image comes straight back (require image/* or octet-stream MIME).
  if (kind === 'image' && (type.startsWith('image/') || type.startsWith('application/octet-stream'))) {
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length === 0) return {};
    const mime = type.startsWith('image/') ? type.split(';')[0].trim() : 'image/png';
    return { images: [`data:${mime};base64,${buffer.toString('base64')}`] };
  }

  const text = await response.text();
  let json: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    json = parsed as Record<string, unknown>;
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
    if (typeof transcript !== 'string') return {};
    return { text: transcript };
  }

  if (kind === 'image') {
    const data = Array.isArray(json.data) ? json.data : [];
    const images: string[] = [];
    for (const item of data) {
      if (!item || typeof item !== 'object') continue;
      const entry = item as { b64_json?: string; url?: string };
      if (typeof entry.b64_json === 'string' && entry.b64_json) {
        images.push(
          entry.b64_json.startsWith('data:')
            ? entry.b64_json
            : `data:image/png;base64,${entry.b64_json}`
        );
      } else if (typeof entry.url === 'string' && entry.url) {
        images.push(entry.url);
      }
    }
    return { images };
  }

  // Video start/poll responses share the same status reader.
  return readVideoStatusResult(json);
}

/**
 * Reads the answer to a video job status check.
 *
 * A job that is still running carries a status and nothing else. A finished
 * job carries the file itself, as a URL or as base64, and both conventions
 * appear in the wild. Every known spelling of "done" is accepted, because a
 * backend that says "completed" and one that says "succeeded" mean the same
 * thing and neither should read as still-running.
 */
export function readVideoStatusResult(json: Record<string, unknown>): MediaResult {
  const id = typeof json.id === 'string' ? json.id : undefined;
  const status = typeof json.status === 'string' ? json.status : undefined;

  const videoUrl =
    (typeof json.video_url === 'string' && json.video_url) ||
    (typeof json.url === 'string' && json.url) ||
    (typeof json.video === 'string' && json.video) ||
    undefined;

  const b64 =
    (typeof json.video_base64 === 'string' && json.video_base64) ||
    (typeof json.b64_json === 'string' && json.b64_json) ||
    undefined;

  const result: MediaResult = { id, status };
  if (videoUrl) {
    result.video = videoUrl.startsWith('data:') || videoUrl.startsWith('http')
      ? videoUrl
      : `data:video/mp4;base64,${videoUrl}`;
    result.status = 'succeeded';
  } else if (b64) {
    result.video = b64.startsWith('data:') ? b64 : `data:video/mp4;base64,${b64}`;
    result.status = 'succeeded';
  }

  // Nested shapes. Some backends answer { data: { video_url } }, { data: [{ url }] },
  // or { result: { status: 'failed' } } rather than putting fields at the top level.
  for (const key of ['data', 'result', 'output', 'video']) {
    const nested = json[key];
    if (!nested || typeof nested !== 'object') continue;
    const candidate = Array.isArray(nested)
      ? nested.find((el) => el && typeof el === 'object')
      : nested;
    if (!candidate || typeof candidate !== 'object') continue;

    const nestedResult = readVideoStatusResult(candidate as Record<string, unknown>);
    if (nestedResult.video && !result.video) {
      return {
        id: result.id ?? nestedResult.id,
        status: 'succeeded',
        video: nestedResult.video,
      };
    }
    if (!result.id && nestedResult.id) result.id = nestedResult.id;
    if (!result.status && nestedResult.status) result.status = nestedResult.status;
  }

  return result;
}

/** The calls that ask a backend how a video job is getting on, in order. */
export function videoStatusCalls(
  row: ProviderRecord,
  jobId: string
): MediaCall[] {
  const base = baseOf(row);
  const origin = originOf(row.apiUrl);
  const bearer: Record<string, string> = row.apiKey
    ? { Authorization: `Bearer ${row.apiKey}` }
    : {};

  const calls: MediaCall[] = [];
  if (base) {
    calls.push({
      url: `${base}/videos/generations/${encodeURIComponent(jobId)}`,
      headers: bearer,
      body: undefined,
    });
  }
  if (origin) {
    calls.push({
      url: `${origin}/v4/ai/video-model/status`,
      headers: {
        'Content-Type': 'application/json',
        ...bearer,
        'ai-gateway-protocol-version': GATEWAY_PROTOCOL_VERSION,
        'ai-gateway-auth-method': 'bearer',
        'ai-video-model-specification-version': 'v4',
      },
      body: { id: jobId },
    });
  }
  return calls;
}
