/**
 * Probes the audio and image endpoints a provider offers.
 *
 * The shapes are OpenAI's, because that is what a gateway is expected to
 * speak. This checks that the provider behind the gateway agrees.
 *
 * Run with: npx tsx scripts/probe-media.ts [providerName]
 */
import { PrismaClient } from '@prisma/client';
import { chatCompletionsUrl } from '../src/lib/gateway/providers';
import 'dotenv/config';

const prisma = new PrismaClient();

/** A second of silence, as a wav file. */
function silentWav(): Buffer {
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
  return buffer;
}

async function main() {
  const name = process.argv[2] || 'vercel';
  const provider = await prisma.provider.findUnique({ where: { name } });
  if (!provider) {
    console.error(`No provider named ${name}.`);
    process.exit(1);
  }

  const chatUrl = chatCompletionsUrl(provider.apiUrl) || '';
  const base = chatUrl.replace(/\/chat\/completions$/, '');

  console.log(`provider: ${name}`);
  console.log(`base:     ${base}\n`);

  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${provider.apiKey}`,
  };

  // 1. Text to speech.
  for (const model of ['openai/tts-1', 'google/gemini-3.8-flash-tts', 'mistral/voxtral-mini-tts-3']) {
    const res = await fetch(`${base}/audio/speech`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ model, input: 'The gateway keeps the failover in one place.', voice: 'alloy' }),
    });
    const type = res.headers.get('content-type') || '';
    const body = await res.text();
    console.log(`audio/speech ${model}: ${res.status} ${type}`);
    if (!res.ok) console.log(`   ${body.slice(0, 220)}`);
    else console.log(`   ${body.length} bytes`);
  }

  // 2. Speech to text.
  const form = new FormData();
  form.append('model', 'openai/gpt-4o-mini-transcribe');
  form.append('file', new Blob([new Uint8Array(silentWav())], { type: 'audio/wav' }), 'audio.wav');
  const stt = await fetch(`${base}/audio/transcriptions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${provider.apiKey}` },
    body: form,
  });
  const sttBody = await stt.text();
  console.log(`\naudio/transcriptions: ${stt.status}`);
  console.log(`   ${sttBody.slice(0, 260)}`);

  // 3. Image generation.
  for (const model of ['bfl/flux-3-image', 'bfl/flux-2-pro']) {
    const res = await fetch(`${base}/images/generations`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ model, prompt: 'A red cube on a white table', n: 1 }),
    });
    const body = await res.text();
    console.log(`\nimages/generations ${model}: ${res.status}`);
    console.log(`   ${body.slice(0, 260)}`);
  }

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
