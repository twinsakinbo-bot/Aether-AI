/**
 * Probes the gateway's own media routes.
 *
 * The Vercel AI Gateway serves speech and transcription on its own versioned
 * routes rather than the OpenAI ones, and takes the model in a header.
 *
 * Run with: npx tsx scripts/probe-media-routes.ts [providerName]
 */
import { PrismaClient } from '@prisma/client';
import { chatCompletionsUrl } from '../src/lib/gateway/providers';
import 'dotenv/config';

const prisma = new PrismaClient();

/** A second of silence, as a wav file, base64 encoded. */
function silentWavBase64(): string {
  const sampleRate = 8000;
  const samples = sampleRate;
  const dataSize = samples * 2;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);
  return buffer.toString('base64');
}

async function main() {
  const name = process.argv[2] || 'vercel';
  const provider = await prisma.provider.findUnique({ where: { name } });
  if (!provider) {
    console.error(`No provider named ${name}.`);
    process.exit(1);
  }

  const chat = chatCompletionsUrl(provider.apiUrl) || '';
  const base = chat.replace(/\/chat\/completions$/, '');
  const origin = base.replace(/\/v\d+$/, '');

  console.log(`provider: ${name}`);
  console.log(`base:     ${base}\n`);

  // The gateway's own media routes. They are versioned separately from the
  // chat route, take the model in a header, and carry a protocol version.
  const gatewayHeaders = {
    'Content-Type': 'application/json',
    'ai-gateway-protocol-version': '0.0.1',
    'ai-gateway-auth-method': 'bearer',
    Authorization: `Bearer ${provider.apiKey}`,
  };

  // 1. Speech generation.
  for (const model of ['openai/tts-1', 'google/gemini-3.8-flash-tts', 'mistral/voxtral-mini-tts-3']) {
    const res = await fetch(`${origin}/v4/ai/speech-model`, {
      method: 'POST',
      headers: {
        ...gatewayHeaders,
        'ai-model-id': model,
        'ai-speech-model-specification-version': 'v4',
      },
      body: JSON.stringify({
        text: 'The gateway keeps the failover in one place.',
        voice: 'alloy',
        outputFormat: 'mp3',
      }),
    });
    const body = await res.text();
    console.log(`speech-model ${model}: ${res.status}`);
    console.log(`   ${body.slice(0, 200)}`);
  }

  // 2. Transcription.
  for (const model of ['openai/gpt-4o-transcribe', 'google/gemini-3.5-transcribe']) {
    const res = await fetch(`${origin}/v4/ai/transcription-model`, {
      method: 'POST',
      headers: {
        ...gatewayHeaders,
        'ai-model-id': model,
        'ai-transcription-model-specification-version': 'v4',
      },
      body: JSON.stringify({
        audio: silentWavBase64(),
        mediaType: 'audio/wav',
      }),
    });
    const body = await res.text();
    console.log(`\ntranscription-model ${model}: ${res.status}`);
    console.log(`   ${body.slice(0, 240)}`);
  }

  // 3. Video.
  const res = await fetch(`${origin}/v4/ai/video-model/start`, {
    method: 'POST',
    headers: {
      ...gatewayHeaders,
      'ai-model-id': 'alibaba/wan-v2.6-t2v',
      'ai-video-model-specification-version': 'v4',
    },
    body: JSON.stringify({ prompt: 'a red cube turning', duration: 2 }),
  });
  const videoBody = await res.text();
  console.log(`\nvideo-model/start: ${res.status}`);
  console.log(`   ${videoBody.slice(0, 240)}`);

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
