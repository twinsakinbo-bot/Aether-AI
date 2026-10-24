/**
 * Probes the audio shapes a provider actually serves.
 *
 * The dedicated `/audio/speech` and `/audio/transcriptions` routes are not
 * everywhere. The models that turn text into audio, and audio into text, are
 * served through the chat route with an audio body.
 *
 * Run with: npx tsx scripts/probe-audio.ts [providerName]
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

  const url = chatCompletionsUrl(provider.apiUrl) || '';
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${provider.apiKey}`,
  };

  console.log(`provider: ${name}\nurl: ${url}\n`);

  // 1. Text to speech, the way OpenAI's audio models are called.
  const ttsBodies: Record<string, unknown>[] = [
    {
      model: 'openai/tts-1',
      messages: [{ role: 'user', content: 'The gateway keeps the failover in one place.' }],
      modalities: ['text', 'audio'],
      audio: { voice: 'alloy' },
    },
    {
      model: 'google/gemini-3.8-flash-tts',
      messages: [{ role: 'user', content: 'The gateway keeps the failover in one place.' }],
      modalities: ['text', 'audio'],
      audio: { voice: 'Kore' },
    },
    {
      model: 'mistral/voxtral-mini-tts-3',
      messages: [{ role: 'user', content: 'The gateway keeps the failover in one place.' }],
    },
  ];

  for (const body of ttsBodies) {
    const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
    const text = await res.text();
    console.log(`tts ${body.model}: ${res.status}`);
    console.log(`   ${text.slice(0, 300)}\n`);
  }

  // 2. Speech to text, with the audio in the message.
  const audio = silentWavBase64();
  const sttBody = {
    model: 'openai/gpt-4o-transcribe',
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: 'What is in this recording?' },
          { type: 'input_audio', input_audio: { data: audio, format: 'wav' } },
        ],
      },
    ],
  };

  const stt = await fetch(url, { method: 'POST', headers, body: JSON.stringify(sttBody) });
  const sttText = await stt.text();
  console.log(`stt openai/gpt-4o-transcribe: ${stt.status}`);
  console.log(`   ${sttText.slice(0, 400)}`);

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
