import { prisma } from '@/lib/db/prisma';
import { getPlan } from '@/lib/billing/plans';

export interface Entitlements {
  planId: string;
  monthlyMessages: number;
  monthlyTokens: number;
  usedMessages: number;
  usedTokens: number;
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function getEntitlements(userId?: string | null, planId: string = 'free'): Promise<Entitlements> {
  const plan = getPlan(planId);
  if (!userId) {
    return {
      planId: plan.id,
      monthlyMessages: plan.monthlyMessages,
      monthlyTokens: plan.monthlyTokens,
      usedMessages: 0,
      usedTokens: 0,
    };
  }

  try {
    const rows = await prisma.usageLog.findMany({
      where: { userId },
      select: { requestCount: true, tokensUsed: true },
    });
    const usedMessages = rows.reduce((s, r) => s + r.requestCount, 0);
    const usedTokens = rows.reduce((s, r) => s + r.tokensUsed, 0);
    return {
      planId: plan.id,
      monthlyMessages: plan.monthlyMessages,
      monthlyTokens: plan.monthlyTokens,
      usedMessages,
      usedTokens,
    };
  } catch {
    return {
      planId: plan.id,
      monthlyMessages: plan.monthlyMessages,
      monthlyTokens: plan.monthlyTokens,
      usedMessages: 0,
      usedTokens: 0,
    };
  }
}

export async function recordUsage(
  userId: string | null | undefined,
  ipAddress: string,
  tokensUsed: number
): Promise<void> {
  if (!userId) return;
  try {
    const date = today();
    const existing = await prisma.usageLog.findFirst({
      where: { userId, date },
    });
    if (existing) {
      await prisma.usageLog.update({
        where: { id: existing.id },
        data: {
          requestCount: existing.requestCount + 1,
          tokensUsed: existing.tokensUsed + tokensUsed,
        },
      });
    } else {
      await prisma.usageLog.create({
        data: { userId, ipAddress, requestCount: 1, tokensUsed, date },
      });
    }
  } catch {
    // Metering failures are non-blocking
  }
}

export function estimateTokens(text: string): number {
  return Math.ceil((text || '').length / 4);
}

export function isOverLimit(ent: Entitlements): boolean {
  return ent.usedMessages >= ent.monthlyMessages || ent.usedTokens >= ent.monthlyTokens;
}