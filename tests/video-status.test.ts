import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/db/prisma', () => ({ prisma: {} }));

import {
  readVideoStatusResult,
  videoStatusCalls,
  readMediaResult,
} from '@/lib/gateway/media';

/**
 * Video job results.
 *
 * A video job is asynchronous: the backend answers with an id, and the file
 * arrives later on a status read. The status reader is the only thing
 * standing between "the render finished" and "the user sees their video",
 * so every shape a backend might answer with is pinned here. A reader that
 * misses a shape shows a finished video as still-processing forever, which
 * reads to a user as a broken product.
 */

describe('reading a finished video job', () => {
  it('reads a top-level video_url', () => {
    const result = readVideoStatusResult({
      id: 'job-1',
      status: 'succeeded',
      video_url: 'https://cdn.example.com/v.mp4',
    });
    expect(result.video).toBe('https://cdn.example.com/v.mp4');
    expect(result.status).toBe('succeeded');
  });

  it('reads a top-level url', () => {
    const result = readVideoStatusResult({
      id: 'job-2',
      status: 'running',
      url: 'https://cdn.example.com/v2.mp4',
    });
    expect(result.video).toBe('https://cdn.example.com/v2.mp4');
    expect(result.status).toBe('succeeded');
  });

  it('reads base64 video and wraps it as a data URL', () => {
    const result = readVideoStatusResult({
      id: 'job-3',
      status: 'completed',
      video_base64: 'AAAAIGZ0eXBpc29t',
    });
    expect(result.video).toBe('data:video/mp4;base64,AAAAIGZ0eXBpc29t');
  });

  it('reads a data URL that already carries its prefix', () => {
    const result = readVideoStatusResult({
      id: 'job-4',
      video: 'data:video/mp4;base64,AAAA',
    });
    expect(result.video).toBe('data:video/mp4;base64,AAAA');
  });

  it('finds the video inside nested objects', () => {
    const result = readVideoStatusResult({
      id: 'job-5',
      status: 'completed',
      data: { video_url: 'https://cdn.example.com/nested.mp4' },
    });
    expect(result.video).toBe('https://cdn.example.com/nested.mp4');
  });

  it('a job still running reports its status with no video', () => {
    const result = readVideoStatusResult({
      id: 'job-6',
      status: 'processing',
      progress: 40,
    });
    expect(result.video).toBeUndefined();
    expect(result.status).toBe('processing');
  });

  it('a failure status with no file is not read as a success', () => {
    const result = readVideoStatusResult({
      id: 'job-7',
      status: 'failed',
      error: 'out of capacity',
    });
    expect(result.video).toBeUndefined();
    expect(result.status).toBe('failed');
  });

  it('an unrecognised shape does not throw and reports no video', () => {
    const result = readVideoStatusResult({ id: 'job-8', progress: 10 });
    expect(result.video).toBeUndefined();
  });
});

describe('the media result reader captures an immediate video', () => {
  it('a backend that answers the start call with the file is a success', async () => {
    const response = new Response(
      JSON.stringify({ id: 'job-9', status: 'succeeded', video_url: 'https://cdn.example.com/direct.mp4' }),
      { headers: { 'Content-Type': 'application/json' } }
    );
    const result = await readMediaResult('video', response);
    expect(result.video).toBe('https://cdn.example.com/direct.mp4');
    expect(result.status).toBe('succeeded');
  });

  it('a backend that answers with a job id reports the id', async () => {
    const response = new Response(
      JSON.stringify({ id: 'job-10', status: 'queued' }),
      { headers: { 'Content-Type': 'application/json' } }
    );
    const result = await readMediaResult('video', response);
    expect(result.id).toBe('job-10');
    expect(result.status).toBe('queued');
    expect(result.video).toBeUndefined();
  });
});

describe('video status calls', () => {
  const row = {
    id: 'p1',
    name: 'test-provider',
    displayName: 'Test',
    type: 'openai-compatible',
    apiUrl: 'https://api.example.com/v1/chat/completions',
    model: 'test-model',
    apiKey: 'secret-key',
    priority: 1,
    isEnabled: true,
    isSystem: true,
  };

  it('tries the OpenAI-style GET route first', () => {
    const calls = videoStatusCalls(row, 'job-11');
    expect(calls[0].url).toBe('https://api.example.com/v1/videos/generations/job-11');
    expect(calls[0].url).not.toContain('chat');
    expect(calls[0].headers.Authorization).toBe('Bearer secret-key');
  });

  it('then tries the gateway status route as a POST', () => {
    const calls = videoStatusCalls(row, 'job-12');
    expect(calls[1].url).toContain('/v4/ai/video-model/status');
    expect(JSON.stringify(calls[1].body)).toContain('job-12');
  });

  it('escapes the job id in the URL', () => {
    const calls = videoStatusCalls(row, 'job/../13');
    expect(calls[0].url).toContain(encodeURIComponent('job/../13'));
  });
});
