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

  const bearer: Record<string, string> = row.apiKey
    ? { Authorization: `Bearer ${row.apiKey}` }
    : {};

  if (kind === 'speech') {
    const calls: MediaCall[] = [];
    if (row.apiKey) {
      calls.push({
        url: `${base}/audio/speech`,
        headers: { 'Content-Type': 'application/json', ...bearer },
        body: {
          model,
          input: input.text,
          voice: input.voice || 'alloy',
          response_format: input.format || 'mp3',
          speed: input.speed,
        },
      });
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
          speed: input.speed,
        },
      });
    }

    const voiceLower = (input.voice || '').toLowerCase();
    const lang = voiceLower.includes('vi') || voiceLower.includes('viet')
      ? 'vi'
      : voiceLower.includes('fr') || voiceLower.includes('french')
      ? 'fr'
      : voiceLower.includes('es') || voiceLower.includes('spanish')
      ? 'es'
      : voiceLower.includes('de') || voiceLower.includes('german')
      ? 'de'
      : voiceLower.includes('ja') || voiceLower.includes('japan')
      ? 'ja'
      : 'en';

    calls.push({
      url: `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${lang}&q=${encodeURIComponent(input.text || '')}`,
      headers: { 'User-Agent': 'Mozilla/5.0' },
      body: undefined,
    });

    return calls;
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
    const rawSize = input.size || '1024x1024';
    let width = 1024;
    let height = 1024;
    if (rawSize === '16:9' || rawSize.startsWith('1792') || rawSize.startsWith('1280')) {
      width = 1280;
      height = 720;
    } else if (rawSize === '9:16' || rawSize.includes('1792') || rawSize.startsWith('720')) {
      width = 720;
      height = 1280;
    } else if (rawSize === '4:3') {
      width = 1024;
      height = 768;
    } else if (rawSize === '3:4') {
      width = 768;
      height = 1024;
    }

    const cleanModel = (model || '').toLowerCase().includes('turbo') ? 'turbo' : 'flux';
    const calls: MediaCall[] = [];

    if (row.apiKey) {
      calls.push({
        url: `${base}/images/generations`,
        headers: { 'Content-Type': 'application/json', ...bearer },
        body: {
          model,
          prompt: input.prompt,
          n: input.count || 1,
          size: `${width}x${height}`,
        },
      });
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
          size: `${width}x${height}`,
          outputFormat: 'base64',
        },
      });
    }

    calls.push({
      url: `https://image.pollinations.ai/prompt/${encodeURIComponent(input.prompt || '')}?width=${width}&height=${height}&model=${encodeURIComponent(cleanModel)}&nologo=true`,
      headers: {},
      body: undefined,
    });

    return calls;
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

export async function readMediaResult(
  kind: MediaKind,
  response: Response
): Promise<MediaResult> {
  const type = (response.headers.get('content-type') || '').toLowerCase();

  // Binary audio comes straight back.
  if (kind === 'speech' && !type.includes('application/json')) {
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length === 0) return {};
    return { audio: buffer };
  }

  // Binary image comes straight back.
  if (kind === 'image' && (type.startsWith('image/') || !type.includes('application/json'))) {
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length === 0) return {};
    return { images: [`data:${type || 'image/jpeg'};base64,${buffer.toString('base64')}`] };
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
      if (typeof entry.b64_json === 'string') {
        images.push(entry.b64_json.startsWith('data:') ? entry.b64_json : `data:image/png;base64,${entry.b64_json}`);
      } else if (typeof entry.url === 'string') {
        images.push(entry.url);
      }
    }
    return { images };
  }

  const id = typeof json.id === 'string' ? json.id : undefined;
  const status = typeof json.status === 'string' ? json.status : undefined;
  // A backend that answers with the finished file rather than a job id is
  // read by the same rules the status poll uses.
  const finished = readVideoStatusResult(json);
  return finished.video ? { id, status: 'succeeded', video: finished.video } : { id, status };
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

  // Nested shapes. Some backends answer { data: { video_url } } or
  // { result: { url } } rather than putting the file at the top level.
  for (const key of ['data', 'result', 'output', 'video']) {
    const nested = json[key];
    if (nested && typeof nested === 'object' && !result.video) {
      const nestedResult = readVideoStatusResult(nested as Record<string, unknown>);
      if (nestedResult.video) return nestedResult;
    }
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

  return [
    {
      url: `${base}/videos/generations/${encodeURIComponent(jobId)}`,
      headers: bearer,
      body: undefined,
    },
    {
      url: `${origin}/v4/ai/video-model/status`,
      headers: {
        'Content-Type': 'application/json',
        ...bearer,
        'ai-gateway-protocol-version': GATEWAY_PROTOCOL_VERSION,
        'ai-gateway-auth-method': 'bearer',
        'ai-video-model-specification-version': 'v4',
      },
      body: { id: jobId },
    },
  ];
}
