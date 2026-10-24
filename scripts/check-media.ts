/**
 * Drives the audio and image endpoints the way a caller would.
 *
 * It creates a key, asks for a picture, asks for speech, transcribes the
 * speech back, and revokes the key. That is the whole loop: the same one a
 * client runs.
 *
 * Run with: SITE_URL=http://localhost:3111 npx tsx scripts/check-media.ts
 */
import { PrismaClient } from '@prisma/client';
import { createApiKey, revokeApiKey } from '../src/lib/gateway/keys';
import 'dotenv/config';

const prisma = new PrismaClient();
const site = process.env.SITE_URL || 'http://localhost:3111';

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

/** The first model of a kind, straight from the catalogue. */
async function firstModel(kind: string, capability: string): Promise<string | null> {
  const row = await prisma.gatewayModel.findFirst({
    where: { isEnabled: true, kind, capabilities: { contains: capability } },
    orderBy: { slug: 'asc' },
    select: { slug: true },
  });
  return row?.slug ?? null;
}

async function main() {
  const user = await prisma.user.findFirst({
    where: { role: 'ADMIN' },
    select: { id: true, email: true, plan: true },
  });
  if (!user) {
    console.error('No admin account.');
    process.exit(1);
  }

  const created = await createApiKey(user.id, 'media check');
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${created.plaintext}`,
  };

  console.log(`account: ${user.email} (${user.plan})\n`);

  try {
    // 1. A picture.
    const imageModel = await firstModel('image', 'image');
    console.log(`image model: ${imageModel}`);
    const imageRes = await fetch(`${site}/api/v1/images/generations`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: imageModel,
        prompt: 'A red cube on a white table',
        n: 1,
      }),
    });
    const imageBody = await imageRes.json();
    const image = imageBody?.data?.[0]?.b64_json;
    console.log(`images/generations: ${imageRes.status}`);
    console.log(`   ${image ? `${image.length} base64 characters` : JSON.stringify(imageBody).slice(0, 220)}`);

    // 2. Speech. The first model alphabetically is not necessarily one the
    //    account can reach, so each is tried and the results are reported.
    const speechModels = await prisma.gatewayModel.findMany({
      where: { isEnabled: true, kind: 'audio', capabilities: 'speech' },
      select: { slug: true },
      orderBy: { slug: 'asc' },
      take: 8,
    });

    console.log('\naudio/speech, model by model:');
    for (const model of speechModels) {
      const speechRes = await fetch(`${site}/api/v1/audio/speech`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: model.slug,
          input: 'The gateway keeps the failover in one place.',
          response_format: 'mp3',
        }),
      });
      const speech = await speechRes.arrayBuffer();
      const type = speechRes.headers.get('content-type') || '';
      console.log(
        `   ${model.slug.padEnd(34)} ${speechRes.status}  ${
          speechRes.ok ? `${speech.byteLength} bytes ${type}` : Buffer.from(speech).toString('utf8').slice(0, 80)
        }`
      );
    }

    // 3. Transcription.
    const transcriptionModel = (await firstModel('audio', 'transcription')) || '';
    console.log(`\ntranscription model: ${transcriptionModel}`);
    const form = new FormData();
    form.append('model', transcriptionModel);
    form.append('file', new Blob([new Uint8Array(silentWav())], { type: 'audio/wav' }), 'audio.wav');
    const sttRes = await fetch(`${site}/api/v1/audio/transcriptions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${created.plaintext}` },
      body: form,
    });
    const sttBody = await sttRes.json();
    console.log(`audio/transcriptions: ${sttRes.status}`);
    console.log(`   ${JSON.stringify(sttBody).slice(0, 240)}`);
  } finally {
    await revokeApiKey(user.id, created.id);
    console.log('\nkey revoked.');
    await prisma.$disconnect();
  }
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
