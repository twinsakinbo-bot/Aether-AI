import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { AI_CONFIG } from '@/lib/ai/config';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  try {
    const gatewayKey = process.env.AI_GATEWAY_API_KEY || AI_CONFIG.gateway.apiKey;
    const gatewayModel = process.env.GATEWAY_MODEL || AI_CONFIG.gateway.model;
    const gatewayAvailable = Boolean(gatewayKey && gatewayKey.trim().length > 0);

    const groqKey = process.env.GROQ_API_KEY || AI_CONFIG.groq.apiKey;
    const cerebrasKey = process.env.CEREBRAS_API_KEY || AI_CONFIG.cerebras.apiKey;
    const openrouterKey = process.env.OPENROUTER_API_KEY || AI_CONFIG.openrouter.apiKey;

    const providerHealth: any = {
      gateway: {
        name: 'Vercel AI Gateway (Primary)',
        configured: gatewayAvailable,
        status: gatewayAvailable ? 'Online' : 'Missing API Key',
        model: gatewayModel,
      },
      groq: {
        name: 'Groq (Backup)',
        configured: Boolean(groqKey && groqKey.trim().length > 0),
        status: groqKey ? 'Online' : 'Missing API Key',
      },
      cerebras: {
        name: 'Cerebras (Backup)',
        configured: Boolean(cerebrasKey && cerebrasKey.trim().length > 0),
        status: cerebrasKey ? 'Online' : 'Missing API Key',
      },
      openrouter: {
        name: 'OpenRouter (Fallback)',
        configured: Boolean(openrouterKey && openrouterKey.trim().length > 0),
        status: openrouterKey ? 'Online' : 'Missing API Key',
      },
    };

    const recentEvents = await prisma.providerEvent.findMany({
      take: 20,
      orderBy: { createdAt: 'desc' },
    });

    const totalRequests = await prisma.providerEvent.count();
    const fallbacksTriggered = await prisma.providerEvent.count({
      where: { fallbackTriggered: true },
    });

    return NextResponse.json({
      health: providerHealth,
      metrics: {
        totalRequests,
        fallbacksTriggered,
      },
      recentEvents,
    });
  } catch (err: unknown) {
    const error = err as Error;
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
