import { NextRequest, NextResponse } from 'next/server';
import { AI_CONFIG } from '@/lib/ai/config';
import {
  CHAT_MODEL_CANDIDATES,
  modelDisplayName,
  modelProvider,
} from '@/lib/ai/model-access';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

interface GatewayModel {
  id: string;
}

export async function GET(req: NextRequest) {
  const gatewayKey = process.env.AI_GATEWAY_API_KEY || AI_CONFIG.gateway.apiKey;

  let availableIds: Set<string> | null = null;
  if (gatewayKey) {
    try {
      const res = await fetch('https://ai-gateway.vercel.sh/v1/models', {
        headers: {
          Authorization: `Bearer ${gatewayKey}`,
          'Content-Type': 'application/json',
        },
      });
      if (res.ok) {
        const data = await res.json();
        const list: GatewayModel[] = data.data || [];
        availableIds = new Set(list.map((m) => m.id));
      }
    } catch {
      availableIds = null;
    }
  }

  const candidates = CHAT_MODEL_CANDIDATES.filter(
    (c) => !availableIds || availableIds.has(c.id)
  );

  const models = candidates.map((c) => ({
    id: c.id,
    name: modelDisplayName(c.id),
    provider: modelProvider(c.id),
    planRequired: c.planRequired,
    isFree: c.planRequired === 'free',
  }));

  return NextResponse.json({
    object: 'list',
    configured: Boolean(gatewayKey),
    data: models,
  });
}