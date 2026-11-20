import { NextRequest, NextResponse } from 'next/server';
import { resolveSession } from '@/lib/auth/session';
import { checkIsAdmin } from '@/lib/gateway/auth';
import { effectivePlanFor } from '@/lib/billing/plans';
import { prisma } from '@/lib/db/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Who the caller is.
 *
 * The dashboard needs the account's role to decide whether to show the admin
 * link, and the session lives in the browser so a server component cannot
 * read it. This returns the caller's own details and nothing else, derived
 * from the request rather than from anything the caller sends.
 */
export async function GET(req: NextRequest) {
  const session = await resolveSession(req);

  if (session.isGuest || !session.userId) {
    return NextResponse.json({ error: 'Sign in to see your account.' }, { status: 401 });
  }

  let role = 'USER';
  let plan = session.plan || 'free';
  let name: string | null = null;

  try {
    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: { role: true, plan: true, planCurrentPeriodEnd: true, name: true },
    });
    if (user) {
      role = user.role || 'USER';
      plan = effectivePlanFor(user.plan || plan, user.planCurrentPeriodEnd);
      name = user.name;
    }
  } catch {
    // Fall back to what the session carries.
  }

  const isAdmin = role === 'ADMIN' || (await checkIsAdmin(session));

  return NextResponse.json({
    data: {
      id: session.userId,
      email: session.email,
      name,
      role,
      plan,
      isAdmin,
    },
  });
}
